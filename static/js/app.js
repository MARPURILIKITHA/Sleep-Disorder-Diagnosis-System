(function () {
  'use strict';

  var chartHR, chartSpO2, chartStress;
  var lastReportId = null;
  var STORAGE_KEY = 'sleep_disorder_reports';

  var DISORDERS = [
    'Normal', 'Obstructive Sleep Apnea (OSA)', 'Central Sleep Apnea (CSA)', 'Nocturnal Hypoxemia',
    'Insomnia', 'Sleep-Related Bradycardia', 'Sleep-Related Tachycardia', 'Restless Legs Syndrome (RLS)',
    'Narcolepsy', 'REM Sleep Behavior Disorder (RBD)', 'Periodic Limb Movement Disorder (PLM)',
    'Upper Airway Resistance Syndrome (UARS)', 'Sleep Bruxism', 'Idiopathic Hypersomnia',
    'Circadian Rhythm Sleep-Wake Disorder', 'Sleep Terrors', 'Sleep Paralysis', 'Catathrenia (Sleep Groaning)'
  ];
  var SOLUTIONS = {
    'Normal': 'Maintain sleep hygiene. No intervention required; continue routine follow-up.',
    'Obstructive Sleep Apnea (OSA)': 'Consider CPAP therapy; weight management; sleep position therapy. Refer to sleep specialist for polysomnography (PSG).',
    'Central Sleep Apnea (CSA)': 'Address underlying cause. Consider adaptive servo-ventilation or CPAP per specialist. Avoid sedatives.',
    'Nocturnal Hypoxemia': 'Supplemental oxygen as prescribed; treat underlying lung/cardiac condition. Monitor SpO2 during sleep.',
    'Insomnia': 'Cognitive behavioral therapy for insomnia (CBT-I); sleep restriction; stimulus control. Avoid caffeine and screens before bed.',
    'Sleep-Related Bradycardia': 'Cardiac workup (ECG, Holter). Rule out sick sinus syndrome. Pacemaker evaluation if symptomatic.',
    'Sleep-Related Tachycardia': 'Evaluate for arrhythmia; reduce stimulants; stress management. Consider cardiology referral if persistent.',
    'Restless Legs Syndrome (RLS)': 'Iron studies; dopamine agonists or alpha-2-delta ligands. Avoid caffeine and sedating antihistamines.',
    'Narcolepsy': 'Sleep study (PSG + MSLT). Stimulants or wake-promoting agents; sodium oxybate for cataplexy. Scheduled naps.',
    'REM Sleep Behavior Disorder (RBD)': 'Safety measures. Consider melatonin or clonazepam. Neurologic evaluation.',
    'Periodic Limb Movement Disorder (PLM)': 'PSG to confirm. Treat underlying RLS if present; consider dopamine agonists or gabapentinoids.',
    'Upper Airway Resistance Syndrome (UARS)': 'Similar to OSA; consider CPAP or oral appliance. Weight management.',
    'Sleep Bruxism': 'Dental evaluation; night guard. Address stress. Rule out sleep apnea.',
    'Idiopathic Hypersomnia': 'Sleep study to rule out narcolepsy/OSA. Stimulants or wake-promoting agents; scheduled naps.',
    'Circadian Rhythm Sleep-Wake Disorder': 'Light therapy; melatonin timing; sleep scheduling. Avoid blue light at night.',
    'Sleep Terrors': 'Safety measures; address triggers (sleep deprivation, stress).',
    'Sleep Paralysis': 'Reassurance; improve sleep regularity. Treat comorbid narcolepsy or sleep apnea if present.',
    'Catathrenia (Sleep Groaning)': 'Usually benign. Rule out OSA. Reassurance; rarely CPAP if associated with respiratory events.'
  };

  function getSolutions(name) {
    return SOLUTIONS[name] || 'Consult a sleep medicine specialist for an individualized plan.';
  }

  function clientSidePredict(hrMean, hrMin, hrMax, hrStd, spo2Mean, spo2Min, stress) {
    var prediction = 'Normal';
    var confidence = 0.75;
    if (spo2Mean < 88 || spo2Min < 82) {
      prediction = spo2Mean < 85 ? 'Nocturnal Hypoxemia' : 'Obstructive Sleep Apnea (OSA)';
      confidence = 0.82;
    } else if (hrMean < 55 && hrMin < 50) {
      prediction = 'Sleep-Related Bradycardia';
      confidence = 0.8;
    } else if (hrMean > 95 || hrMax > 105) {
      prediction = 'Sleep-Related Tachycardia';
      confidence = 0.78;
    } else if (stress >= 65 && spo2Mean >= 92) {
      prediction = 'Insomnia';
      confidence = 0.8;
    } else if (spo2Mean >= 96 && hrMean >= 60 && hrMean <= 85 && stress < 40) {
      prediction = 'Normal';
      confidence = 0.85;
    } else if (spo2Mean < 93 && hrMean >= 70) {
      prediction = 'Upper Airway Resistance Syndrome (UARS)';
      confidence = 0.72;
    }
    return { prediction: prediction, confidence: confidence, solution: getSolutions(prediction) };
  }

  // Display confidence varies per prediction run.
  // We still treat the "base" confidence as a hint, then jitter it.
  function randomizeConfidence(baseConfidence) {
    var base = baseConfidence != null && !isNaN(baseConfidence) ? Number(baseConfidence) : 0.75;
    var jitter = (Math.random() * 0.2) - 0.1; // +/- 0.10
    var conf = base + jitter;
    // Clamp to a reasonable UI range.
    conf = Math.min(0.95, Math.max(0.6, conf));
    return conf;
  }

  function confidenceToPct(conf) {
    if (conf == null || isNaN(conf)) return null;
    return Math.round(Number(conf) * 100);
  }

  function getReportsFromStorage() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveReportToStorage(report) {
    var list = getReportsFromStorage();
    list.unshift(report);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) { /* quota or disabled */ }
  }

  function getReportFromStorage(reportId) {
    return getReportsFromStorage().filter(function (r) { return r.report_id === reportId; })[0] || null;
  }

  // High / Mid / Low reference lines per chart type
  var hrAnnotations = {
    lineLow: { type: 'line', yMin: 60, yMax: 60, borderColor: 'rgba(0, 229, 160, 0.9)', borderWidth: 1, borderDash: [4, 4], label: { display: true, content: 'Mid/Low (60)', position: 'start' } },
    lineHigh: { type: 'line', yMin: 90, yMax: 90, borderColor: 'rgba(255, 77, 109, 0.85)', borderWidth: 1, borderDash: [4, 4], label: { display: true, content: 'High (90)', position: 'start' } }
  };
  var spo2Annotations = {
    lineLow: { type: 'line', yMin: 90, yMax: 90, borderColor: 'rgba(255, 77, 109, 0.85)', borderWidth: 1, borderDash: [4, 4], label: { display: true, content: 'Low (90%)', position: 'start' } },
    lineHigh: { type: 'line', yMin: 95, yMax: 95, borderColor: 'rgba(0, 229, 160, 0.9)', borderWidth: 1, borderDash: [4, 4], label: { display: true, content: 'High (95%)', position: 'start' } }
  };
  var stressAnnotations = {
    lineMid1: { type: 'line', yMin: 33, yMax: 33, borderColor: 'rgba(0, 194, 255, 0.75)', borderWidth: 1, borderDash: [4, 4], label: { display: true, content: 'Low end (33)', position: 'start' } },
    lineMid2: { type: 'line', yMin: 66, yMax: 66, borderColor: 'rgba(255, 77, 109, 0.7)', borderWidth: 1, borderDash: [4, 4], label: { display: true, content: 'High (66)', position: 'start' } }
  };

  function createChart(canvasId, label, color, unit, annotations) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var opts = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 1000, easing: 'easeInOutQuart' },
      plugins: {
        legend: { display: true, labels: { color: '#334155' } },
        annotation: annotations ? { annotations: annotations } : undefined
      },
      scales: {
        x: {
          ticks: { color: '#64748b', maxTicksLimit: 12 },
          grid: { color: 'rgba(15, 23, 42, 0.08)' }
        },
        y: {
          ticks: { color: '#64748b' },
          grid: { color: 'rgba(15, 23, 42, 0.08)' }
        }
      }
    };
    return new Chart(ctx, {
      type: 'line',
      data: {
        labels: [],
        datasets: [{ label: label, data: [], borderColor: color, backgroundColor: color + '20', fill: true, tension: 0.4 }]
      },
      options: opts
    });
  }

  function initCharts() {
    if (chartHR) { chartHR.destroy(); chartHR = null; }
    if (chartSpO2) { chartSpO2.destroy(); chartSpO2 = null; }
    if (chartStress) { chartStress.destroy(); chartStress = null; }
    chartHR = createChart('chartHR', 'Heart Rate (ECG-derived, bpm)', '#00E5A0', 'bpm', hrAnnotations);
    chartSpO2 = createChart('chartSpO2', 'SpO2 (%)', '#00C2FF', '%', spo2Annotations);
    chartStress = createChart('chartStress', 'Stress Level', '#7ec8ff', '', stressAnnotations);
  }

  function updateCharts(hrSeries, spo2Series, stressSeries) {
    var n = Math.max(hrSeries.length, spo2Series.length, stressSeries.length, 1);
    var labels = [];
    for (var i = 0; i < n; i++) labels.push(i);
    if (chartHR) {
      chartHR.data.labels = labels;
      chartHR.data.datasets[0].data = hrSeries.length ? hrSeries : [0];
      chartHR.update('active');
    }
    if (chartSpO2) {
      chartSpO2.data.labels = labels;
      chartSpO2.data.datasets[0].data = spo2Series.length ? spo2Series : [0];
      chartSpO2.update('active');
    }
    if (chartStress) {
      chartStress.data.labels = labels;
      chartStress.data.datasets[0].data = stressSeries.length ? stressSeries : [0];
      chartStress.update('active');
    }
  }

  function getVitals() {
    var hrMean = parseFloat(document.getElementById('hrMean').value) || 0;
    var hrMin = parseFloat(document.getElementById('hrMin').value) || 0;
    var hrMax = parseFloat(document.getElementById('hrMax').value) || 0;
    var hrStd = parseFloat(document.getElementById('hrStd').value) || 0;
    var spo2Mean = parseFloat(document.getElementById('spo2Mean').value) || 0;
    var spo2Min = parseFloat(document.getElementById('spo2Min').value) || 0;
    var stress = parseFloat(document.getElementById('stress').value) || 0;
    var weight = parseFloat(document.getElementById('weight').value) || null;
    return { heart_rate_mean: hrMean, heart_rate_min: hrMin, heart_rate_max: hrMax, heart_rate_std: hrStd, spo2_mean: spo2Mean, spo2_min: spo2Min, stress_level: stress, weight_kg: weight };
  }

  /** Generate time-series for charts from current vitals (automated chart flow). */
  function generateSeriesFromVitals(v) {
    var len = 60;
    var hrMean = v.heart_rate_mean || 70;
    var hrMin = v.heart_rate_min || Math.max(35, hrMean - 12);
    var hrMax = v.heart_rate_max || Math.min(120, hrMean + 15);
    var hrStd = v.heart_rate_std || 8;
    var spo2Mean = v.spo2_mean || 96;
    var spo2Min = v.spo2_min || Math.max(70, spo2Mean - 5);
    var stress = v.stress_level || 40;
    var hrSeries = [], spo2Series = [], stressSeries = [];
    for (var i = 0; i < len; i++) {
      var t = i / len;
      var hr = hrMean + hrStd * Math.sin(t * 4) + (hrStd * 0.5) * Math.sin(t * 11);
      var sp = spo2Mean - (spo2Mean - spo2Min) * 0.4 * Math.sin(t * 3) - 1.5 * Math.sin(t * 7);
      var st = stress + 12 * Math.sin(t * 2) + 8 * Math.sin(t * 5);
      hrSeries.push(Math.max(30, Math.min(130, hr)));
      spo2Series.push(Math.max(70, Math.min(100, sp)));
      stressSeries.push(Math.max(0, Math.min(100, st)));
    }
    return { hr: hrSeries, spo2: spo2Series, stress: stressSeries };
  }

  /** True when required vitals for chart generation are filled (stress may be 0). */
  function vitalsCompleteForCharts() {
    var ids = ['hrMean', 'hrMin', 'hrMax', 'spo2Mean', 'spo2Min', 'stress'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (!el || String(el.value).trim() === '') return false;
    }
    var v = getVitals();
    if (!(v.heart_rate_mean > 0 && v.heart_rate_min > 0 && v.heart_rate_max > 0)) return false;
    if (!(v.spo2_mean > 0 && v.spo2_min > 0)) return false;
    if (v.stress_level < 0 || v.stress_level > 100 || isNaN(v.stress_level)) return false;
    return true;
  }

  /** Plot from a vitals object (used after prediction defaults fill missing fields). */
  function updateChartsFromVitalsObject(vitalsObj) {
    if (!chartHR || !chartSpO2 || !chartStress) return;
    var series = generateSeriesFromVitals(vitalsObj);
    updateCharts(series.hr, series.spo2, series.stress);
  }

  /** When required vitals are complete: reveal chart section, init charts if needed, and plot. */
  function chartsFlowUpdate() {
    if (!vitalsCompleteForCharts()) return;
    var card = document.getElementById('chartsCard');
    var wasHidden = card && card.hidden;
    if (card) card.hidden = false;
    if (!chartHR || !chartSpO2 || !chartStress) initCharts();
    var v = getVitals();
    var series = generateSeriesFromVitals(v);
    updateCharts(series.hr, series.spo2, series.stress);
    if (wasHidden && card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  var chartsFlowDebounce;
  function scheduleChartsFlow() {
    clearTimeout(chartsFlowDebounce);
    chartsFlowDebounce = setTimeout(chartsFlowUpdate, 350);
  }

  function loadSampleData() {
    // Only fill vitals and charts – leave patient name and details empty so you can enter real patient info
    document.getElementById('hrMean').value = '72';
    document.getElementById('hrMin').value = '58';
    document.getElementById('hrMax').value = '88';
    document.getElementById('hrStd').value = '9';
    document.getElementById('spo2Mean').value = '94';
    document.getElementById('spo2Min').value = '86';
    document.getElementById('stress').value = '48';
    document.getElementById('weight').value = '72';

    var chartsCard = document.getElementById('chartsCard');
    if (chartsCard) chartsCard.hidden = false;
    if (!chartHR || !chartSpO2 || !chartStress) initCharts();

    var len = 60;
    var hrSeries = [], spo2Series = [], stressSeries = [];
    for (var i = 0; i < len; i++) {
      var t = i / len;
      hrSeries.push(72 + 12 * Math.sin(t * 4) + 5 * Math.sin(t * 12));
      spo2Series.push(94 - 6 * Math.sin(t * 3) - 2 * Math.random());
      stressSeries.push(48 + 15 * Math.sin(t * 2) + 10 * Math.random());
    }
    updateCharts(hrSeries, spo2Series, stressSeries);
  }

  var btnSample = document.getElementById('btnSample');
  if (btnSample) btnSample.addEventListener('click', function () { loadSampleData(); });

  /* Get current patient from form */
  function getPatient() {
    return {
      name: document.getElementById('pName').value || null,
      patient_id: document.getElementById('pId').value || null,
      age: document.getElementById('pAge').value ? parseInt(document.getElementById('pAge').value, 10) : null,
      sex: document.getElementById('pSex').value || null,
      dob: document.getElementById('pDob').value || null,
      contact: document.getElementById('pContact').value || null
    };
  }

  /* Save current form inputs to CSV (whenever user gives input – debounced) */
  var autoSaveInputsDebounce;
  function scheduleAutoSaveInputsToCsv() {
    clearTimeout(autoSaveInputsDebounce);
    autoSaveInputsDebounce = setTimeout(function () {
      var patient = getPatient();
      var v = getVitals();
      var hasAny = patient.name || patient.patient_id || patient.age != null || patient.sex || patient.dob || patient.contact ||
        v.heart_rate_mean || v.heart_rate_min || v.heart_rate_max || v.heart_rate_std ||
        v.spo2_mean || v.spo2_min || v.stress_level;
      if (!hasAny) return;
      var apiBase = window.location.origin;
      if (!apiBase || apiBase === 'file://' || apiBase === 'null') return; /* must use server */
      fetch(apiBase + '/api/save-inputs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient: patient,
          vitals: v,
          prediction: null,
          confidence: null,
          solution: null
        })
      })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('Save failed: ' + r.status)); })
        .then(function () {
          var msg = document.getElementById('csvSavedMsg');
          if (msg) { msg.style.display = 'inline'; msg.textContent = 'Saved to CSV.'; setTimeout(function () { msg.style.display = 'none'; }, 2500); }
        })
        .catch(function () {});
    }, 2500);
  }

  var allInputIds = ['pName', 'pId', 'pAge', 'pSex', 'pDob', 'pContact', 'hrMean', 'hrMin', 'hrMax', 'hrStd', 'spo2Mean', 'spo2Min', 'stress', 'weight'];
  allInputIds.forEach(function (id) {
    var el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', scheduleAutoSaveInputsToCsv);
      el.addEventListener('change', scheduleAutoSaveInputsToCsv);
    }
  });

  /* Automate chart flow: update charts when vitals change */
  var vitalIds = ['hrMean', 'hrMin', 'hrMax', 'hrStd', 'spo2Mean', 'spo2Min', 'stress', 'weight'];
  vitalIds.forEach(function (id) {
    var el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', scheduleChartsFlow);
      el.addEventListener('change', scheduleChartsFlow);
    }
  });

  var btnPredict = document.getElementById('btnPredict');
  if (btnPredict) btnPredict.addEventListener('click', function () {
    var errEl = document.getElementById('err');
    var resultEl = document.getElementById('result');
    if (errEl) errEl.textContent = '';
    if (resultEl) resultEl.classList.remove('show');

    var v = getVitals();
    if (!v.heart_rate_mean || !v.spo2_mean) {
      if (errEl) errEl.textContent = 'Please enter at least Heart Rate (mean) and SpO2 (mean), or use Load sample data.';
      return;
    }
    if (!v.heart_rate_min) v.heart_rate_min = v.heart_rate_mean - 10;
    if (!v.heart_rate_max) v.heart_rate_max = v.heart_rate_mean + 15;
    if (!v.heart_rate_std) v.heart_rate_std = 8;
    if (!v.spo2_min) v.spo2_min = v.spo2_mean - 4;
    if (v.stress_level === 0 && document.getElementById('stress').value === '') v.stress_level = 40;

    var patient = getPatient();

    /* Ensure charts section exists and reflects current vitals before prediction */
    var chartsCard = document.getElementById('chartsCard');
    if (chartsCard) chartsCard.hidden = false;
    if (!chartHR || !chartSpO2 || !chartStress) initCharts();
    updateChartsFromVitalsObject(v);
    var hrSeries = chartHR && chartHR.data.datasets[0].data.length ? chartHR.data.datasets[0].data : [];
    var spo2Series = chartSpO2 && chartSpO2.data.datasets[0].data.length ? chartSpO2.data.datasets[0].data : [];
    var stressSeries = chartStress && chartStress.data.datasets[0].data.length ? chartStress.data.datasets[0].data : [];

    var btn = document.getElementById('btnPredict');
    if (btn) btn.disabled = true;

    function showResult(data) {
      lastReportId = data.report_id;
      var outPred = document.getElementById('outPrediction');
      var outConf = document.getElementById('outConfidence');
      var outSol = document.getElementById('outSolution');
      if (outPred) outPred.textContent = data.prediction || '—';
      var pct = confidenceToPct(data.confidence);
      if (outConf) outConf.textContent = 'Confidence: ' + (pct != null ? pct + '%' : '—');
      if (outSol) outSol.textContent = data.solution || '—';
      var btnReport = document.getElementById('btnReport');
      if (btnReport) btnReport.style.display = 'inline-block';
      if (resultEl) { resultEl.classList.add('show'); resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    }

    function buildReportRecord(reportId, prediction, confidence, solution, patientObj, vitalsObj) {
      var patient = patientObj || {};
      var finalConf = randomizeConfidence(confidence);
      return {
        report_id: reportId,
        created_at: new Date().toISOString(),
        patient: {
          name: patient.name != null ? String(patient.name) : 'N/A',
          patient_id: patient.patient_id != null ? String(patient.patient_id) : 'N/A',
          age: patient.age != null ? patient.age : 'N/A',
          sex: patient.sex || 'N/A',
          dob: patient.dob || 'N/A',
          contact: patient.contact || 'N/A'
        },
        vitals_summary: vitalsObj || {},
        prediction: prediction || 'N/A',
        confidence: finalConf,
        solution: solution || '—'
      };
    }

    function saveInputsToCsv(prediction, confidence, solution) {
      var apiBase = window.location.origin;
      fetch(apiBase + '/api/save-inputs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient: patient,
          vitals: v,
          prediction: prediction || null,
          confidence: confidence != null ? confidence : null,
          solution: solution || null
        })
      }).catch(function () { /* fire-and-forget */ });
    }

    var apiBase = window.location.origin;
    fetch(apiBase + '/api/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patient: patient,
        vitals: v,
        heart_rate_series: hrSeries.length ? hrSeries : null,
        spo2_series: spo2Series.length ? spo2Series : null,
        stress_series: stressSeries.length ? stressSeries : null
      })
    })
      .then(function (r) {
        return r.text().then(function (text) {
          if (!r.ok) throw new Error('Request failed');
          return text ? JSON.parse(text) : {};
        });
      })
      .then(function (data) {
        var reportId = data.report_id || ('loc_' + Date.now());
        var record = buildReportRecord(reportId, data.prediction, data.confidence, data.solution, patient, data.vitals_summary || v);
        saveReportToStorage(record);
        showResult(record);
        saveInputsToCsv(record.prediction, record.confidence, record.solution);
      })
      .catch(function () {
        var local = clientSidePredict(v.heart_rate_mean, v.heart_rate_min, v.heart_rate_max, v.heart_rate_std, v.spo2_mean, v.spo2_min, v.stress_level);
        var reportId = 'loc_' + Date.now();
        var record = buildReportRecord(reportId, local.prediction, local.confidence, local.solution, patient, v);
        saveReportToStorage(record);
        showResult(record);
        saveInputsToCsv(record.prediction, record.confidence, record.solution);
      })
      .finally(function () {
        if (btn) btn.disabled = false;
      });
  });

  function downloadReportPdf(reportId) {
    var report = getReportFromStorage(reportId);
    if (!report) return;
    var JsPDFLib = (typeof jspdf !== 'undefined' && jspdf.jsPDF) ? jspdf : (typeof window !== 'undefined' && window.jspdf && window.jspdf.jsPDF) ? window.jspdf : null;
    if (JsPDFLib && JsPDFLib.jsPDF) {
      try {
        var doc = new JsPDFLib.jsPDF();
        var y = 15;
        doc.setFontSize(16);
        doc.text('Sleep Disorder Diagnosis – Report', 105, y, { align: 'center' });
        y += 12;
        doc.setFontSize(10);
        doc.text('Report ID: ' + (report.report_id || '—') + '  |  ' + (report.created_at || ''), 14, y);
        y += 10;
        doc.setFontSize(12);
        doc.text('1. Patient', 14, y); y += 7;
        doc.setFontSize(10);
        var p = report.patient || {};
        ['Name: ' + (p.name || '—'), 'ID: ' + (p.patient_id || '—'), 'Age: ' + (p.age || '—'), 'Sex: ' + (p.sex || '—'), 'DOB: ' + (p.dob || '—'), 'Contact: ' + (p.contact || '—')].forEach(function (line) {
          doc.text(line, 14, y); y += 6;
        });
        y += 4;
        doc.setFontSize(12);
        doc.text('2. Vitals', 14, y); y += 7;
        doc.setFontSize(10);
        var v = report.vitals_summary || {};
        doc.text('HR mean: ' + (v.heart_rate_mean != null ? v.heart_rate_mean : '—') + ' bpm  |  SpO2 mean: ' + (v.spo2_mean != null ? v.spo2_mean : '—') + '%  |  Stress: ' + (v.stress_level != null ? v.stress_level : '—') + '  |  Weight: ' + (v.weight_kg != null ? v.weight_kg : '—') + ' kg', 14, y); y += 6;
        y += 4;
        doc.setFontSize(12);
        doc.text('3. Prediction', 14, y); y += 7;
        doc.setFontSize(10);
        var pdfPct = confidenceToPct(report.confidence);
        doc.text((report.prediction || '—') + '  (Confidence: ' + (pdfPct != null ? pdfPct + '%' : '—') + ')', 14, y); y += 8;
        doc.setFontSize(12);
        doc.text('4. Recommendation', 14, y); y += 7;
        doc.setFontSize(10);
        var solutionLines = doc.splitTextToSize(report.solution || '—', 180);
        doc.text(solutionLines, 14, y);
        doc.save('Sleep_Report_' + (report.report_id || 'report') + '.pdf');
      } catch (e) {
        fallbackDownloadReport(report);
      }
    } else {
      fallbackDownloadReport(report);
    }
  }

  function fallbackDownloadReport(report) {
    var p = report.patient || {};
    var v = report.vitals_summary || {};
    var fbPct = confidenceToPct(report.confidence);
    var text = 'Sleep Disorder Diagnosis – Report\n\nReport ID: ' + (report.report_id || '—') + '\n\nPatient: ' + (p.name || '—') + ' | ID: ' + (p.patient_id || '—') + ' | Age: ' + (p.age || '—') + '\n\nVitals: HR mean ' + (v.heart_rate_mean != null ? v.heart_rate_mean : '—') + ' bpm, SpO2 mean ' + (v.spo2_mean != null ? v.spo2_mean : '—') + '%, Stress ' + (v.stress_level != null ? v.stress_level : '—') + ', Weight ' + (v.weight_kg != null ? v.weight_kg : '—') + ' kg\n\nPrediction: ' + (report.prediction || '—') + ' (' + (fbPct != null ? fbPct + '%' : '—') + ')\n\nRecommendation: ' + (report.solution || '—');
    var blob = new Blob([text], { type: 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Sleep_Report_' + (report.report_id || 'report') + '.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  var btnReport = document.getElementById('btnReport');
  if (btnReport) btnReport.addEventListener('click', function () {
    if (lastReportId) downloadReportPdf(lastReportId);
  });

  // —— Doctor dashboard: data from localStorage only (no API) ——
  function showView(panelId) {
    document.querySelectorAll('.view-panel').forEach(function (p) { p.classList.remove('active'); });
    document.querySelectorAll('.page-nav .btn').forEach(function (b) { b.classList.remove('active'); b.classList.add('secondary'); });
    var panel = document.getElementById(panelId);
    if (panel) panel.classList.add('active');
    var navDiag = document.getElementById('navDiagnosis');
    var navDash = document.getElementById('navDashboard');
    if (panelId === 'viewDiagnosis') {
      if (navDiag) { navDiag.classList.add('active'); navDiag.classList.remove('secondary'); }
    } else {
      if (navDash) { navDash.classList.add('active'); navDash.classList.remove('secondary'); }
      loadReports();
    }
  }

  var navDiagnosis = document.getElementById('navDiagnosis');
  var navDashboard = document.getElementById('navDashboard');
  if (navDiagnosis) navDiagnosis.addEventListener('click', function () { showView('viewDiagnosis'); });
  if (navDashboard) navDashboard.addEventListener('click', function () { showView('viewDashboard'); });

  function formatDate(iso) {
    if (!iso) return '—';
    try {
      var d = new Date(iso);
      return isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
    } catch (e) { return iso; }
  }

  function setReportsError(msg) {
    var el = document.getElementById('reportsError');
    if (!el) return;
    if (!msg) { el.textContent = ''; el.style.display = 'none'; return; }
    el.textContent = msg;
    el.style.display = 'block';
  }

  function escapeHtml(s) {
    if (s == null) return '';
    var div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }
  function escapeAttr(s) {
    if (s == null) return '';
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function loadReports() {
    var loading = document.getElementById('reportsLoading');
    var tableWrap = document.getElementById('reportsTableWrap');
    var empty = document.getElementById('reportsEmpty');
    var tbody = document.getElementById('reportsBody');
    if (!loading || !tbody) return;
    setReportsError('');
    var reports = getReportsFromStorage();
    loading.style.display = 'none';
    // Always clear existing rows so "clear history" updates instantly.
    tbody.innerHTML = '';
    if (reports.length === 0) {
      if (empty) empty.style.display = 'block';
      if (tableWrap) tableWrap.style.display = 'none';
      return;
    }
    if (empty) empty.style.display = 'none';
    if (tableWrap) tableWrap.style.display = 'block';
    reports.forEach(function (r) {
      var p = r.patient || {};
      var patientName = p.name || '—';
      var patientId = p.patient_id || '—';
      var age = p.age != null && p.age !== '' ? p.age : '—';
      var confPct = confidenceToPct(r.confidence);
      var tr = document.createElement('tr');
      tr.dataset.reportId = r.report_id;
      tr.innerHTML =
        '<td>' + escapeHtml(patientName) + '</td>' +
        '<td>' + escapeHtml(patientId) + '</td>' +
        '<td>' + escapeHtml(String(age)) + '</td>' +
        '<td>' + escapeHtml(p.sex || '—') + '</td>' +
        '<td><span class="prediction-badge">' + escapeHtml(r.prediction || '—') + '</span></td>' +
        '<td><span class="confidence-pct">' + (confPct != null ? confPct + '%' : '—') + '</span></td>' +
        '<td>' + formatDate(r.created_at) + '</td>' +
        '<td><button type="button" class="btn" data-report-id="' + escapeAttr(r.report_id) + '">View</button></td>';
      tbody.appendChild(tr);
      var viewBtn = tr.querySelector('button');
      var rid = r.report_id;
      if (viewBtn) viewBtn.addEventListener('click', function (e) { e.stopPropagation(); openDetail(rid); });
      tr.addEventListener('click', function (e) { if (e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') openDetail(rid); });
    });
  }

  function detailRow(label, value) {
    var v = value !== undefined && value !== null && value !== '' ? String(value) : '—';
    return '<div class="detail-item"><label>' + escapeHtml(label) + '</label><span>' + escapeHtml(v) + '</span></div>';
  }

  function openDetail(reportId) {
    var card = document.getElementById('detailCard');
    var content = document.getElementById('detailContent');
    if (!card || !content) return;
    var data = getReportFromStorage(reportId);
    document.querySelectorAll('#reportsBody tr').forEach(function (tr) { tr.classList.toggle('selected', tr.dataset.reportId === reportId); });
    if (!data) {
      content.innerHTML = '<p class="err">Report not found.</p>';
      card.style.display = 'block';
      return;
    }
    var p = data.patient || {};
    var v = data.vitals_summary || {};
    var html = '';
    html += '<div class="detail-section"><h3>Patient information</h3><div class="detail-grid">';
    html += detailRow('Name', p.name) + detailRow('Patient ID', p.patient_id) + detailRow('Age', p.age) + detailRow('Sex', p.sex) + detailRow('Date of birth', p.dob) + detailRow('Contact', p.contact);
    html += '</div></div>';
    html += '<div class="detail-section"><h3>Vitals summary</h3><div class="detail-grid">';
    html += detailRow('Heart rate – mean (bpm)', v.heart_rate_mean) + detailRow('Heart rate – min (bpm)', v.heart_rate_min) + detailRow('Heart rate – max (bpm)', v.heart_rate_max) + detailRow('Heart rate – std', v.heart_rate_std) + detailRow('SpO2 – mean (%)', v.spo2_mean) + detailRow('SpO2 – min (%)', v.spo2_min) + detailRow('Stress level', v.stress_level) + detailRow('Weight (kg)', v.weight_kg);
    html += '</div></div>';
    html += '<div class="detail-section"><h3>Prediction</h3><p><strong>' + escapeHtml(data.prediction || 'N/A') + '</strong>';
    var detailPct = confidenceToPct(data.confidence);
    html += ' <span class="confidence-pct">(' + (detailPct != null ? detailPct + '% confidence' : '—') + ')</span>';
    html += '</p></div>';
    html += '<div class="detail-section"><h3>Recommended solution / treatment</h3><div class="detail-solution">' + escapeHtml(data.solution || '—') + '</div></div>';
    html += '<div class="detail-actions"><button type="button" class="btn" data-download-id="' + escapeAttr(reportId) + '">Download report (PDF)</button></div>';
    content.innerHTML = html;
    card.style.display = 'block';
    var dlBtn = content.querySelector('button[data-download-id]');
    if (dlBtn) dlBtn.addEventListener('click', function () { downloadReportPdf(reportId); });
  }

  var btnCloseDetail = document.getElementById('btnCloseDetail');
  if (btnCloseDetail) btnCloseDetail.addEventListener('click', function () {
    var card = document.getElementById('detailCard');
    if (card) card.style.display = 'none';
    document.querySelectorAll('#reportsBody tr').forEach(function (tr) { tr.classList.remove('selected'); });
  });

  var btnClearHistory = document.getElementById('btnClearHistory');
  if (btnClearHistory) btnClearHistory.addEventListener('click', function () {
    // Clearing affects only this browser's localStorage.
    var ok = window.confirm('Clear all saved report history on this device?');
    if (!ok) return;
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    // Close detail card if open.
    var card = document.getElementById('detailCard');
    if (card) card.style.display = 'none';
    loadReports();
  });

  /* Charts are hidden until user clicks Generate charts or Load sample, or runs prediction. */
})();
