"""
Sleep Disorder Diagnosis.
ML prediction from Heart Rate, SpO2, Stress; patient details; PDF report download.
"""
from pathlib import Path
from datetime import datetime
import csv
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import StreamingResponse, FileResponse, RedirectResponse
from pydantic import BaseModel
from typing import List, Optional
import uuid

from model import predict, get_solutions, FEATURES, DISORDERS
from report_pdf import build_report_pdf

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
BACKEND_DIR = Path(__file__).resolve().parent
CSV_PATH = BACKEND_DIR / "user_inputs.csv"

CSV_HEADERS = [
    "saved_at", "patient_name", "patient_id", "age", "sex", "dob", "contact",
    "heart_rate_mean", "heart_rate_min", "heart_rate_max", "heart_rate_std",
    "spo2_mean", "spo2_min", "stress_level",
    "prediction", "confidence", "solution",
]

app = FastAPI(title="Sleep Disorder Diagnosis API", version="1.0.0")

# In-memory store for last report (for download); key = report_id
_report_store = {}


class PatientDetails(BaseModel):
    name: Optional[str] = None
    patient_id: Optional[str] = None
    age: Optional[int] = None
    sex: Optional[str] = None
    dob: Optional[str] = None
    contact: Optional[str] = None


class VitalsSummary(BaseModel):
    heart_rate_mean: float
    heart_rate_min: float
    heart_rate_max: float
    heart_rate_std: float
    spo2_mean: float
    spo2_min: float
    stress_level: float


class PredictRequest(BaseModel):
    patient: Optional[PatientDetails] = None
    vitals: VitalsSummary
    # Optional time series for charts (not used by model, used by frontend)
    heart_rate_series: Optional[List[float]] = None
    spo2_series: Optional[List[float]] = None
    stress_series: Optional[List[float]] = None


class SaveInputsVitals(BaseModel):
    """Vitals for CSV save – all optional so partial form data is accepted."""
    heart_rate_mean: Optional[float] = 0
    heart_rate_min: Optional[float] = 0
    heart_rate_max: Optional[float] = 0
    heart_rate_std: Optional[float] = 0
    spo2_mean: Optional[float] = 0
    spo2_min: Optional[float] = 0
    stress_level: Optional[float] = 0


class SaveInputsRequest(BaseModel):
    """Request body for saving user inputs to CSV."""
    patient: Optional[PatientDetails] = None
    vitals: Optional[SaveInputsVitals] = None
    prediction: Optional[str] = None
    confidence: Optional[float] = None
    solution: Optional[str] = None


def _append_inputs_to_csv(patient: dict, vitals: dict, prediction: Optional[str] = None, confidence: Optional[float] = None, solution: Optional[str] = None) -> None:
    """Append one row to user_inputs.csv; create file with headers if missing."""
    p = patient or {}
    row = {
        "saved_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"),
        "patient_name": (p.get("name") or "").strip() or "",
        "patient_id": (p.get("patient_id") or "").strip() or "",
        "age": p.get("age") if p.get("age") is not None else "",
        "sex": (p.get("sex") or "").strip() or "",
        "dob": (p.get("dob") or "").strip() or "",
        "contact": (p.get("contact") or "").strip() or "",
        "heart_rate_mean": vitals.get("heart_rate_mean", ""),
        "heart_rate_min": vitals.get("heart_rate_min", ""),
        "heart_rate_max": vitals.get("heart_rate_max", ""),
        "heart_rate_std": vitals.get("heart_rate_std", ""),
        "spo2_mean": vitals.get("spo2_mean", ""),
        "spo2_min": vitals.get("spo2_min", ""),
        "stress_level": vitals.get("stress_level", ""),
        "prediction": (prediction or "").strip() or "",
        "confidence": confidence if confidence is not None else "",
        "solution": (solution or "").strip() or "",
    }
    file_exists = CSV_PATH.exists()
    with open(CSV_PATH, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_HEADERS, quoting=csv.QUOTE_MINIMAL)
        if not file_exists:
            writer.writeheader()
        writer.writerow(row)


@app.post("/api/save-inputs")
def api_save_inputs(req: SaveInputsRequest):
    """Save user inputs (patient + vitals + optional prediction) to user_inputs.csv."""
    try:
        patient = (req.patient or PatientDetails()).model_dump() or {}
        vitals = (req.vitals or SaveInputsVitals()).model_dump() or {}
        # Ensure CSV directory exists and path is absolute
        CSV_PATH.parent.mkdir(parents=True, exist_ok=True)
        _append_inputs_to_csv(
            patient,
            vitals,
            prediction=req.prediction,
            confidence=req.confidence,
            solution=req.solution,
        )
        return {"ok": True, "message": "Inputs saved to CSV.", "path": str(CSV_PATH)}
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to save inputs: " + str(e))


@app.post("/api/predict")
def api_predict(req: PredictRequest):
    """Run ML prediction and return disorder, confidence, solutions."""
    v = req.vitals
    disorder_name, disorder_idx, probs = predict(
        v.heart_rate_mean, v.heart_rate_min, v.heart_rate_max, v.heart_rate_std,
        v.spo2_mean, v.spo2_min, v.stress_level,
    )
    solution = get_solutions(disorder_name)
    confidence = probs.get(disorder_name, 0.0)
    patient = (req.patient or PatientDetails()).model_dump() or {}
    vitals_dict = v.model_dump()
    report_id = str(uuid.uuid4())[:8]
    probs_dict = {k: round(v, 4) for k, v in probs.items()}
    _report_store[report_id] = {
        "patient": {k: (v or "N/A") for k, v in patient.items()},
        "vitals_summary": vitals_dict,
        "prediction": disorder_name,
        "confidence": round(confidence, 4),
        "probabilities": probs_dict,
        "solution": solution,
        "created_at": datetime.utcnow().isoformat() + "Z",
    }
    return {
        "prediction": disorder_name,
        "confidence": round(confidence, 4),
        "probabilities": {k: round(v, 4) for k, v in probs.items()},
        "solution": solution,
        "report_id": report_id,
        "vitals_summary": vitals_dict,
    }


@app.get("/api/reports")
def list_reports():
    """List all stored reports for doctor dashboard (newest first)."""
    items = []
    for rid, data in _report_store.items():
        patient = data.get("patient") or {}
        items.append({
            "report_id": rid,
            "patient_name": patient.get("name") or "—",
            "patient_id": patient.get("patient_id") or "—",
            "age": patient.get("age"),
            "sex": patient.get("sex"),
            "prediction": data.get("prediction") or "N/A",
            "confidence": data.get("confidence"),
            "created_at": data.get("created_at"),
        })
    items.sort(key=lambda x: x.get("created_at") or "", reverse=True)
    return {"reports": items}


@app.get("/api/reports/{report_id}")
def get_report_details(report_id: str):
    """Get full report details for a patient (doctor view)."""
    if report_id not in _report_store:
        raise HTTPException(status_code=404, detail="Report not found")
    return _report_store[report_id]


@app.get("/api/report/{report_id}")
def download_report(report_id: str):
    """Generate and download PDF report."""
    if report_id not in _report_store:
        raise HTTPException(status_code=404, detail="Report not found")
    data = _report_store[report_id]
    try:
        buffer = build_report_pdf(
            patient=data.get("patient") or {},
            vitals_summary=data.get("vitals_summary") or {},
            prediction=data.get("prediction") or "N/A",
            solution=data.get("solution") or "N/A",
            confidence=data.get("confidence"),
            probabilities=data.get("probabilities") or {},
            record_id=report_id,
        )
        filename = "Sleep_Disorder_Report_" + report_id + ".pdf"
        return StreamingResponse(
            buffer,
            media_type="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="' + filename + '"'},
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail="Report generation failed: " + str(e))


# Serve HTML and static assets (do not mount at "/" so /api/* is never overridden)
if STATIC_DIR.exists():
    @app.get("/")
    def index():
        return FileResponse(STATIC_DIR / "index.html")
    @app.get("/index.html")
    def index_html():
        return FileResponse(STATIC_DIR / "index.html")
    @app.get("/doctor")
    def doctor_redirect():
        return RedirectResponse(url="/", status_code=302)
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
