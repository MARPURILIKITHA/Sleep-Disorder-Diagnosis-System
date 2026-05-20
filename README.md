# Sleep Disorder Diagnosis (ML + Web)

ML-based sleep disorder prediction from **heart rate** (ECG-derived), **SpO2**, and **stress level**, with a simple website for patient details, vitals charts, **disease prediction**, **solutions**, and **report download**.

## Medical terms (disease prediction)

- **Normal**
- **Obstructive Sleep Apnea (OSA)**
- **Central Sleep Apnea (CSA)**
- **Nocturnal Hypoxemia**
- **Insomnia**
- **Sleep-Related Bradycardia**
- **Sleep-Related Tachycardia**

## Features

- **Patient details:** Name, Patient ID, Age, Sex, DOB, Contact
- **Vital signs:** Heart rate (mean, min, max, std), SpO2 (mean, min), stress level (0–100)
- **Charts:** Heart rate (ECG-derived), SpO2, stress level over time (Chart.js)
- **ML prediction:** Random Forest classifier; outputs disorder name and confidence
- **Solution / treatment:** Short clinical recommendations per disorder
- **Report download:** PDF report with patient details, vitals summary, prediction, and solution

## Run

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Open **http://localhost:8000**

1. Fill **Patient details** (or use “Load sample data”).
2. Enter **vital signs** or click **Load sample data & charts** to fill values and charts.
3. Click **Run disease prediction**.
4. View prediction and **Download report (PDF)**.

## Stack

- **Backend:** Python, FastAPI, scikit-learn (Random Forest), ReportLab (PDF)
- **Frontend:** HTML, CSS, JavaScript, Chart.js
- **Model:** Trained on synthetic clinical-like data; first run creates `backend/saved_models/`

## Disclaimer

For decision support only. Not a substitute for clinical diagnosis or treatment.
