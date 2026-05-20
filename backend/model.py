import numpy as np
import pandas as pd
from pathlib import Path
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
import joblib

# Disorder codes and medical terms (expanded list)
DISORDERS = [
    "Normal",
    "Obstructive Sleep Apnea (OSA)",
    "Central Sleep Apnea (CSA)",
    "Nocturnal Hypoxemia",
    "Insomnia",
    "Sleep-Related Bradycardia",
    "Sleep-Related Tachycardia",
    "Restless Legs Syndrome (RLS)",
    "Narcolepsy",
    "REM Sleep Behavior Disorder (RBD)",
    "Periodic Limb Movement Disorder (PLM)",
    "Upper Airway Resistance Syndrome (UARS)",
    "Sleep Bruxism",
    "Idiopathic Hypersomnia",
    "Circadian Rhythm Sleep-Wake Disorder",
    "Sleep Terrors",
    "Sleep Paralysis",
    "Catathrenia (Sleep Groaning)",
]
DISORDER_CODES = {d: i for i, d in enumerate(DISORDERS)}

# Feature names (medical/clinical)
FEATURES = [
    "heart_rate_mean",      # bpm, ECG-derived
    "heart_rate_min",
    "heart_rate_max",
    "heart_rate_std",       # variability
    "spo2_mean",            # %
    "spo2_min",
    "stress_level",         # 0-100 scale
]
MODEL_DIR = Path(__file__).resolve().parent / "saved_models"
MODEL_PATH = MODEL_DIR / "sleep_disorder_rf.joblib"
SCALER_PATH = MODEL_DIR / "scaler.joblib"
MODEL_VERSION = 2  # Bump to force retrain when data/hyperparams change
VERSION_PATH = MODEL_DIR / "version.txt"


def generate_synthetic_data(n_samples=2000, seed=42):
    """Generate synthetic training data with distinct, well-separated profiles per disorder."""
    np.random.seed(seed)
    n = n_samples
    data = []
    # Use stratified sampling so each class gets enough examples and predictions vary
    samples_per_class = max(n // len(DISORDERS), 80)
    for disorder_idx in range(len(DISORDERS)):
        for _ in range(samples_per_class):
            if disorder_idx == 0:  # Normal - best vitals
                hr_mean, hr_std = np.random.uniform(60, 70), np.random.uniform(3, 6)
                spo2_mean, spo2_min = np.random.uniform(97, 99), np.random.uniform(96, 98)
                stress = np.random.uniform(10, 35)
            elif disorder_idx == 1:  # OSA - low SpO2, elevated HR
                hr_mean, hr_std = np.random.uniform(72, 88), np.random.uniform(10, 18)
                spo2_mean, spo2_min = np.random.uniform(82, 90), np.random.uniform(75, 85)
                stress = np.random.uniform(45, 70)
            elif disorder_idx == 2:  # CSA - low HR, moderate SpO2
                hr_mean, hr_std = np.random.uniform(48, 62), np.random.uniform(10, 20)
                spo2_mean, spo2_min = np.random.uniform(88, 93), np.random.uniform(82, 88)
                stress = np.random.uniform(35, 58)
            elif disorder_idx == 3:  # Nocturnal Hypoxemia - low SpO2, mid HR
                hr_mean, hr_std = np.random.uniform(64, 76), np.random.uniform(6, 12)
                spo2_mean, spo2_min = np.random.uniform(83, 89), np.random.uniform(76, 84)
                stress = np.random.uniform(32, 55)
            elif disorder_idx == 4:  # Insomnia - high stress, good SpO2
                hr_mean, hr_std = np.random.uniform(68, 80), np.random.uniform(6, 12)
                spo2_mean, spo2_min = np.random.uniform(96, 99), np.random.uniform(94, 97)
                stress = np.random.uniform(62, 92)
            elif disorder_idx == 5:  # Bradycardia - very low HR
                hr_mean, hr_std = np.random.uniform(36, 50), np.random.uniform(4, 9)
                spo2_mean, spo2_min = np.random.uniform(95, 99), np.random.uniform(92, 96)
                stress = np.random.uniform(18, 48)
            elif disorder_idx == 6:  # Tachycardia - very high HR
                hr_mean, hr_std = np.random.uniform(92, 108), np.random.uniform(10, 20)
                spo2_mean, spo2_min = np.random.uniform(95, 99), np.random.uniform(93, 97)
                stress = np.random.uniform(48, 78)
            elif disorder_idx == 7:  # RLS - mid vitals, high stress
                hr_mean, hr_std = np.random.uniform(64, 76), np.random.uniform(8, 14)
                spo2_mean, spo2_min = np.random.uniform(96, 99), np.random.uniform(94, 97)
                stress = np.random.uniform(52, 78)
            elif disorder_idx == 8:  # Narcolepsy - variable HR, good SpO2
                hr_mean, hr_std = np.random.uniform(62, 76), np.random.uniform(12, 20)
                spo2_mean, spo2_min = np.random.uniform(97, 99), np.random.uniform(95, 98)
                stress = np.random.uniform(38, 62)
            elif disorder_idx == 9:  # RBD - elevated HR and stress
                hr_mean, hr_std = np.random.uniform(68, 82), np.random.uniform(8, 16)
                spo2_mean, spo2_min = np.random.uniform(95, 99), np.random.uniform(92, 96)
                stress = np.random.uniform(48, 72)
            elif disorder_idx == 10:  # PLM - moderate SpO2 dips
                hr_mean, hr_std = np.random.uniform(60, 74), np.random.uniform(9, 16)
                spo2_mean, spo2_min = np.random.uniform(91, 96), np.random.uniform(88, 93)
                stress = np.random.uniform(42, 68)
            elif disorder_idx == 11:  # UARS - mild SpO2, elevated HR
                hr_mean, hr_std = np.random.uniform(70, 84), np.random.uniform(7, 14)
                spo2_mean, spo2_min = np.random.uniform(90, 95), np.random.uniform(86, 92)
                stress = np.random.uniform(45, 72)
            elif disorder_idx == 12:  # Sleep Bruxism - high stress, good SpO2
                hr_mean, hr_std = np.random.uniform(66, 78), np.random.uniform(6, 12)
                spo2_mean, spo2_min = np.random.uniform(96, 99), np.random.uniform(94, 97)
                stress = np.random.uniform(58, 88)
            elif disorder_idx == 13:  # Idiopathic Hypersomnia - calm vitals, low stress
                hr_mean, hr_std = np.random.uniform(56, 68), np.random.uniform(4, 9)
                spo2_mean, spo2_min = np.random.uniform(97, 99), np.random.uniform(95, 98)
                stress = np.random.uniform(22, 52)
            elif disorder_idx == 14:  # Circadian Rhythm - high stress
                hr_mean, hr_std = np.random.uniform(64, 76), np.random.uniform(6, 13)
                spo2_mean, spo2_min = np.random.uniform(95, 99), np.random.uniform(93, 97)
                stress = np.random.uniform(55, 82)
            elif disorder_idx == 15:  # Sleep Terrors - very high HR
                hr_mean, hr_std = np.random.uniform(82, 100), np.random.uniform(12, 24)
                spo2_mean, spo2_min = np.random.uniform(94, 99), np.random.uniform(91, 96)
                stress = np.random.uniform(55, 88)
            elif disorder_idx == 16:  # Sleep Paralysis - high stress, normal vitals
                hr_mean, hr_std = np.random.uniform(62, 74), np.random.uniform(5, 11)
                spo2_mean, spo2_min = np.random.uniform(97, 99), np.random.uniform(95, 98)
                stress = np.random.uniform(62, 90)
            else:  # Catathrenia (idx 17) - mild SpO2 variation
                hr_mean, hr_std = np.random.uniform(58, 72), np.random.uniform(6, 13)
                spo2_mean, spo2_min = np.random.uniform(92, 97), np.random.uniform(88, 93)
                stress = np.random.uniform(28, 58)
            hr_min = max(35, hr_mean - np.random.uniform(1.5, 2.5) * hr_std)
            hr_max = min(120, hr_mean + np.random.uniform(1.5, 2.5) * hr_std)
            data.append({
                "heart_rate_mean": hr_mean,
                "heart_rate_min": hr_min,
                "heart_rate_max": hr_max,
                "heart_rate_std": hr_std,
                "spo2_mean": spo2_mean,
                "spo2_min": spo2_min,
                "stress_level": stress,
                "disorder": disorder_idx,
            })
    df = pd.DataFrame(data)
    # Shuffle so training order is mixed
    df = df.sample(frac=1, random_state=seed + 1).reset_index(drop=True)
    return df


def train_and_save():
    """Train model on synthetic data and save to disk."""
    df = generate_synthetic_data(n_samples=5400)  # 300 per class for 18 classes
    X = df[FEATURES]
    y = df["disorder"]
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_test_s = scaler.transform(X_test)
    clf = RandomForestClassifier(
        n_estimators=200,
        max_depth=14,
        min_samples_leaf=3,
        class_weight="balanced",
        random_state=42,
    )
    clf.fit(X_train_s, y_train)
    acc = (clf.predict(X_test_s) == y_test).mean()
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf, MODEL_PATH)
    joblib.dump(scaler, SCALER_PATH)
    VERSION_PATH.write_text(str(MODEL_VERSION))
    return acc


def load_model():
    """Load trained model and scaler; train if not found, version mismatch, or class count changed."""
    need_train = False
    if not MODEL_PATH.exists():
        need_train = True
    else:
        try:
            v = int(VERSION_PATH.read_text().strip())
            if v != MODEL_VERSION:
                need_train = True
        except Exception:
            need_train = True
        if not need_train:
            clf = joblib.load(MODEL_PATH)
            if getattr(clf, "n_classes_", None) != len(DISORDERS):
                need_train = True
    if need_train:
        train_and_save()
    return joblib.load(MODEL_PATH), joblib.load(SCALER_PATH)


def predict(heart_rate_mean, heart_rate_min, heart_rate_max, heart_rate_std,
            spo2_mean, spo2_min, stress_level):
    """
    Predict sleep disorder from vital summary stats.
    Returns: (disorder_name, disorder_index, probability_per_class)
    """
    clf, scaler = load_model()
    x = np.array([[heart_rate_mean, heart_rate_min, heart_rate_max, heart_rate_std,
                   spo2_mean, spo2_min, stress_level]], dtype=float)
    x_s = scaler.transform(x)
    pred_idx = int(clf.predict(x_s)[0])
    probs = clf.predict_proba(x_s)[0]
    return DISORDERS[pred_idx], pred_idx, {DISORDERS[i]: float(probs[i]) for i in range(len(DISORDERS))}


def get_solutions(disorder_name):
    """Medical recommendations/solutions per disorder (for report and UI)."""
    solutions = {
        "Normal": "Maintain sleep hygiene. No intervention required; continue routine follow-up.",
        "Obstructive Sleep Apnea (OSA)": "Consider CPAP therapy; weight management; sleep position therapy. Refer to sleep specialist for polysomnography (PSG) and titration.",
        "Central Sleep Apnea (CSA)": "Address underlying cause (heart failure, neurologic). Consider adaptive servo-ventilation (ASV) or CPAP per specialist. Avoid sedatives.",
        "Nocturnal Hypoxemia": "Supplemental oxygen therapy as prescribed; treat underlying lung/cardiac condition. Monitor SpO2 during sleep.",
        "Insomnia": "Cognitive behavioral therapy for insomnia (CBT-I); sleep restriction; stimulus control. Avoid caffeine and screens before bed. Consider short-term hypnotics only if indicated.",
        "Sleep-Related Bradycardia": "Cardiac workup (ECG, Holter). Rule out sick sinus syndrome. Pacemaker evaluation if symptomatic.",
        "Sleep-Related Tachycardia": "Evaluate for arrhythmia; reduce stimulants; stress management. Consider cardiology referral if persistent.",
        "Restless Legs Syndrome (RLS)": "Iron studies; dopamine agonists or alpha-2-delta ligands per guideline. Avoid caffeine and sedating antihistamines. Consider sleep study if PLM suspected.",
        "Narcolepsy": "Sleep study (PSG + MSLT) for diagnosis. Stimulants or wake-promoting agents; sodium oxybate for cataplexy. Scheduled naps; sleep hygiene.",
        "REM Sleep Behavior Disorder (RBD)": "Safety measures (bedroom). Consider melatonin or clonazepam. Neurologic evaluation; monitor for synucleinopathy.",
        "Periodic Limb Movement Disorder (PLM)": "PSG to confirm PLM index. Treat underlying RLS if present; consider dopamine agonists or gabapentinoids.",
        "Upper Airway Resistance Syndrome (UARS)": "Similar to OSA; consider CPAP or oral appliance. Sleep endoscopy if indicated. Weight management.",
        "Sleep Bruxism": "Dental evaluation; night guard. Address stress; consider biofeedback or muscle relaxants. Rule out sleep apnea.",
        "Idiopathic Hypersomnia": "Sleep study to rule out narcolepsy/OSA. Stimulants or wake-promoting agents; scheduled naps. Good sleep hygiene.",
        "Circadian Rhythm Sleep-Wake Disorder": "Light therapy; melatonin timing; sleep scheduling. Avoid blue light at night. Consider chronotherapy.",
        "Sleep Terrors": "Safety measures; address triggers (sleep deprivation, stress). Usually outgrown in children. Rarely benzodiazepines if severe.",
        "Sleep Paralysis": "Reassurance; improve sleep regularity. Treat comorbid narcolepsy or sleep apnea if present. Avoid supine sleep if isolated.",
        "Catathrenia (Sleep Groaning)": "Usually benign. Rule out OSA. Consider PSG. Reassurance; rarely CPAP if associated with respiratory events.",
    }
    return solutions.get(disorder_name, "Consult a sleep medicine specialist for individualized plan.")
