(function () {
  'use strict';

  var apiBase = window.location.origin;

  function formatDate(iso) {
    if (!iso) return '—';
    try {
      var d = new Date(iso);
      return isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
    } catch (e) {
      return iso;
    }
  }

  function showError(elId, msg) {
    var el = document.getElementById(elId);
    if (el) {
      el.textContent = msg || '';
      el.style.display = msg ? 'block' : 'none';
    }
  }

  function loadReports() {
    var loading = document.getElementById('reportsLoading');
    var tableWrap = document.getElementById('reportsTableWrap');
    var empty = document.getElementById('reportsEmpty');
    var errEl = document.getElementById('reportsError');
    var tbody = document.getElementById('reportsBody');

    loading.style.display = 'block';
    tableWrap.style.display = 'none';
    empty.style.display = 'none';
    showError('reportsError', '');

    fetch(apiBase + '/api/reports')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        loading.style.display = 'none';
        var reports = (data && data.reports) || [];
        if (reports.length === 0) {
          empty.style.display = 'block';
          return;
        }
        tableWrap.style.display = 'block';
        tbody.innerHTML = '';
        reports.forEach(function (r) {
          var tr = document.createElement('tr');
          tr.dataset.reportId = r.report_id;
          tr.innerHTML =
            '<td>' + escapeHtml(r.patient_name) + '</td>' +
            '<td>' + escapeHtml(r.patient_id) + '</td>' +
            '<td>' + escapeHtml(String(r.age !== undefined && r.age !== null ? r.age : '—')) + '</td>' +
            '<td>' + escapeHtml(r.sex || '—') + '</td>' +
            '<td><span class="prediction-badge">' + escapeHtml(r.prediction) + '</span></td>' +
            '<td><span class="confidence-pct">' + (r.confidence != null ? (r.confidence * 100).toFixed(1) + '%' : '—') + '</span></td>' +
            '<td>' + formatDate(r.created_at) + '</td>' +
            '<td><button type="button" class="btn" data-report-id="' + escapeAttr(r.report_id) + '">View</button></td>';
          tbody.appendChild(tr);

          tr.querySelector('button').addEventListener('click', function (e) {
            e.stopPropagation();
            openDetail(r.report_id);
          });
          tr.addEventListener('click', function (e) {
            if (e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') {
              openDetail(r.report_id);
            }
          });
        });
      })
      .catch(function (e) {
        loading.style.display = 'none';
        showError('reportsError', 'Failed to load reports: ' + (e.message || 'Unknown error'));
      });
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

  function openDetail(reportId) {
    var card = document.getElementById('detailCard');
    var content = document.getElementById('detailContent');
    content.innerHTML = '<p class="loading-msg">Loading…</p>';
    card.style.display = 'block';

    document.querySelectorAll('#reportsBody tr').forEach(function (tr) {
      tr.classList.toggle('selected', tr.dataset.reportId === reportId);
    });

    fetch(apiBase + '/api/reports/' + reportId)
      .then(function (r) {
        if (!r.ok) throw new Error('Report not found');
        return r.json();
      })
      .then(function (data) {
        var p = data.patient || {};
        var v = data.vitals_summary || {};
        var html = '';

        html += '<div class="detail-section"><h3>Patient information</h3>';
        html += '<div class="detail-grid">';
        html += detailRow('Name', p.name);
        html += detailRow('Patient ID', p.patient_id);
        html += detailRow('Age', p.age);
        html += detailRow('Sex', p.sex);
        html += detailRow('Date of birth', p.dob);
        html += detailRow('Contact', p.contact);
        html += '</div></div>';

        html += '<div class="detail-section"><h3>Vitals summary</h3>';
        html += '<div class="detail-grid">';
        html += detailRow('Heart rate – mean (bpm)', v.heart_rate_mean);
        html += detailRow('Heart rate – min (bpm)', v.heart_rate_min);
        html += detailRow('Heart rate – max (bpm)', v.heart_rate_max);
        html += detailRow('Heart rate – std', v.heart_rate_std);
        html += detailRow('SpO2 – mean (%)', v.spo2_mean);
        html += detailRow('SpO2 – min (%)', v.spo2_min);
        html += detailRow('Stress level', v.stress_level);
        html += '</div></div>';

        html += '<div class="detail-section"><h3>Prediction</h3>';
        html += '<p><strong>' + escapeHtml(data.prediction || 'N/A') + '</strong>';
        if (data.confidence != null) {
          html += ' <span class="confidence-pct">(' + (data.confidence * 100).toFixed(1) + '% confidence)</span>';
        }
        html += '</p></div>';

        html += '<div class="detail-section"><h3>Recommended solution / treatment</h3>';
        html += '<div class="detail-solution">' + escapeHtml(data.solution || '—') + '</div></div>';

        html += '<div class="detail-actions">';
        html += '<a href="' + apiBase + '/api/report/' + reportId + '" target="_blank" class="btn">Download report (PDF)</a>';
        html += '</div>';

        content.innerHTML = html;
      })
      .catch(function (e) {
        content.innerHTML = '<p class="err">Could not load report: ' + escapeHtml(e.message || 'Unknown error') + '</p>';
      });
  }

  function detailRow(label, value) {
    var v = value !== undefined && value !== null && value !== '' ? String(value) : '—';
    return '<div class="detail-item"><label>' + escapeHtml(label) + '</label><span>' + escapeHtml(v) + '</span></div>';
  }

  document.getElementById('btnCloseDetail').addEventListener('click', function () {
    document.getElementById('detailCard').style.display = 'none';
    document.querySelectorAll('#reportsBody tr').forEach(function (tr) { tr.classList.remove('selected'); });
  });

  loadReports();
})();
