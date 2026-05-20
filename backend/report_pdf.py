"""Generate PDF report with patient details, vitals summary, prediction, and solutions."""
from io import BytesIO
from datetime import datetime
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle


def _safe_str(v):
    """Convert to string safely for PDF (no None, escape for XML in Paragraph)."""
    if v is None:
        return "N/A"
    s = str(v).strip()
    return s if s else "N/A"


def _safe_para(text):
    """Escape & and < for ReportLab Paragraph XML."""
    if not text:
        return "N/A"
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_report_pdf(patient, vitals_summary, prediction, solution, record_id=None, confidence=None, probabilities=None):
    """
    patient: dict (name, age, sex, patient_id, dob, contact)
    vitals_summary: dict (heart_rate_mean, heart_rate_min, heart_rate_max, spo2_mean, spo2_min, stress_level, heart_rate_std)
    prediction: str (disorder name)
    solution: str (recommendations)
    confidence: float (0-1)
    probabilities: dict disorder_name -> probability
    """
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=inch, leftMargin=inch, topMargin=inch, bottomMargin=inch)
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="ReportTitle", fontSize=16, alignment=1, spaceAfter=12))
    styles.add(ParagraphStyle(name="ReportSection", fontSize=12, spaceBefore=10, spaceAfter=4))
    styles.add(ParagraphStyle(name="ReportSmall", fontSize=9, spaceBefore=2, spaceAfter=2))
    story = []

    patient = patient or {}
    vitals_summary = vitals_summary or {}
    probabilities = probabilities or {}

    story.append(Paragraph("Sleep Disorder Diagnosis – Clinical Report", styles["ReportTitle"]))
    story.append(Paragraph("Generated: " + datetime.now().strftime("%Y-%m-%d %H:%M") + ((" | Report ID: " + _safe_str(record_id)) if record_id else ""), styles["Normal"]))
    story.append(Spacer(1, 0.3 * inch))

    story.append(Paragraph("1. Patient Details", styles["ReportSection"]))
    pt_data = [
        ["Field", "Value"],
        ["Patient Name", _safe_str(patient.get("name"))],
        ["Patient ID", _safe_str(patient.get("patient_id"))],
        ["Date of Birth", _safe_str(patient.get("dob"))],
        ["Age", _safe_str(patient.get("age"))],
        ["Sex", _safe_str(patient.get("sex"))],
        ["Contact", _safe_str(patient.get("contact"))],
    ]
    pt_table = Table(pt_data, colWidths=[2 * inch, 3 * inch])
    pt_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.grey),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 10),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 12),
        ("BACKGROUND", (0, 1), (-1, -1), colors.beige),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
    ]))
    story.append(pt_table)
    story.append(Spacer(1, 0.2 * inch))

    story.append(Paragraph("2. Vital Signs Summary (ECG-derived HR, SpO2, Stress)", styles["ReportSection"]))
    def _num(k, default=0):
        try:
            v = vitals_summary.get(k, default)
            return float(v) if v is not None else default
        except (TypeError, ValueError):
            return default
    v_data = [
        ["Parameter", "Value", "Unit"],
        ["Heart Rate (mean)", "%.1f" % _num("heart_rate_mean"), "bpm"],
        ["Heart Rate (min)", "%.1f" % _num("heart_rate_min"), "bpm"],
        ["Heart Rate (max)", "%.1f" % _num("heart_rate_max"), "bpm"],
        ["Heart Rate (std)", "%.1f" % _num("heart_rate_std"), "bpm"],
        ["SpO2 (mean)", "%.1f" % _num("spo2_mean"), "%"],
        ["SpO2 (min)", "%.1f" % _num("spo2_min"), "%"],
        ["Stress Level", "%.1f" % _num("stress_level"), "0-100"],
    ]
    v_table = Table(v_data, colWidths=[2.2 * inch, 1.5 * inch, 1.2 * inch])
    v_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.grey),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
        ("BACKGROUND", (0, 1), (-1, -1), colors.lightgrey),
    ]))
    story.append(v_table)
    story.append(Spacer(1, 0.15 * inch))

    story.append(Paragraph("3. Reference Ranges (as on webpage)", styles["ReportSection"]))
    story.append(Paragraph("Heart Rate: <b>High</b> &gt;90 bpm &middot; <b>Mid</b> 60-90 bpm &middot; <b>Low</b> &lt;60 bpm", styles["ReportSmall"]))
    story.append(Paragraph("SpO2: <b>High</b> &gt;95% &middot; <b>Mid</b> 90-95% &middot; <b>Low</b> &lt;90%", styles["ReportSmall"]))
    story.append(Paragraph("Stress: <b>Low</b> 0-33 &middot; <b>Mid</b> 34-66 &middot; <b>High</b> 67-100", styles["ReportSmall"]))
    story.append(Spacer(1, 0.2 * inch))

    story.append(Paragraph("4. Disease Prediction (Sleep Disorder)", styles["ReportSection"]))
    story.append(Paragraph("<b>Predicted condition:</b> " + _safe_para(_safe_str(prediction)), styles["Normal"]))
    if confidence is not None:
        story.append(Paragraph("<b>Confidence:</b> " + "%.1f" % (float(confidence) * 100) + "%", styles["Normal"]))
    story.append(Spacer(1, 0.15 * inch))

    if probabilities:
        story.append(Paragraph("All disease probabilities (risk scores):", styles["Normal"]))
        prob_data = [["Condition", "Probability"]]
        for name, prob in sorted(probabilities.items(), key=lambda x: -x[1]):
            prob_data.append([_safe_para(name), "%.1f" % (float(prob) * 100) + "%"])
        prob_table = Table(prob_data, colWidths=[3.5 * inch, 1.2 * inch])
        prob_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.grey),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
            ("BACKGROUND", (0, 1), (-1, -1), colors.lightgrey),
        ]))
        story.append(prob_table)
        story.append(Spacer(1, 0.15 * inch))

    story.append(Paragraph("5. Recommended Solution / Treatment", styles["ReportSection"]))
    story.append(Paragraph(_safe_para(_safe_str(solution)), styles["Normal"]))
    story.append(Spacer(1, 0.2 * inch))

    story.append(Paragraph("<i>This report is for decision support only. Final diagnosis and treatment must be made by a qualified healthcare provider.</i>", styles["Normal"]))
    story.append(Spacer(1, 0.1 * inch))
    story.append(Paragraph("Report includes: Patient details, vital signs summary, reference ranges (High/Mid/Low), predicted sleep disorder, confidence, all disease probabilities, and recommended treatment.", styles["ReportSmall"]))
    doc.build(story)
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return BytesIO(pdf_bytes)
