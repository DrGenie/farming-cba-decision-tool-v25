
(() => {
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const STATE = {
    fileName: 'None',
    headers: [],
    rows: [],
    groups: [],
    analysis: null,
    mode: 'control',
    controlKey: '',
    treatmentA: '',
    treatmentB: '',
    settings: {
      grainPrice: 500,
      years: 10,
      mode: 'constant',
      initialRate: 5,
      laterRate: 3,
      switchYear: 6
    },
    scenarios: [
      { label: 'Scenario 1', grainPrice: 450, initialRate: 4, laterRate: 3, switchYear: 6, benefitMultiplier: 100, costMultiplier: 100 },
      { label: 'Scenario 2', grainPrice: 550, initialRate: 6, laterRate: 4, switchYear: 6, benefitMultiplier: 105, costMultiplier: 100 },
      { label: 'Scenario 3', grainPrice: 500, initialRate: 5, laterRate: 3, switchYear: 6, benefitMultiplier: 100, costMultiplier: 110 }
    ]
  };

  const FAQ = {
    'missing-results': 'Results are usually missing because the workbook has not been uploaded successfully, key numeric fields are empty, or no control treatment is available. Check that the workbook contains Treatment ID, Amendment Name, Crop_yield_t_ha, and Total Farm Costs_per_ha, then confirm the control selection in the Data tab and rerun the analysis.',
    'empty-rankings': 'The ranking table will stay empty if the tool cannot find at least one treatment and one control group, or if yields and costs are missing after cleaning. Use one row per replicate plot and keep yield and cost cells numeric.',
    'template-structure': 'Use the official template. Enter one row per replicate plot in the Trial_Data sheet. Keep the header row unchanged. The Data_Dictionary sheet is for reference and should not be used for analysis inputs.',
    'control-selection': 'The tool first looks for a treatment labelled Control, No change, or Treatment ID T00. If more than one possible control is found, or the wrong one is detected, choose the correct control manually from the drop-down list in the Data tab.'
  };

  const FIELD_ALIASES = {
    treatmentId: ['Treatment ID', 'treatment id', 'treatment_id'],
    replicateId: ['Replicate ID', 'replicate id', 'replicate_id'],
    amendmentName: ['Amendment Name', 'amendment name', 'amendment_name'],
    practiceLabel: ['Practice Change Label', 'practice change label', 'practice_change_label'],
    yield: ['Crop_yield_t_ha', 'crop_yield_t_ha', 'yield_t_ha', 'yield'],
    totalCost: ['Total Farm Costs_per_ha', 'total farm costs_per_ha', 'total_cost_per_ha', 'total cost per ha']
  };

  const KPI_LABELS = {
    benefits: 'Present value of benefits',
    costs: 'Present value of costs',
    npv: 'Net present value',
    bcr: 'Benefit-cost ratio',
    gpm: 'Gross profit margin',
    rows: 'Replicate rows used'
  };

  function init() {
    bindTabs();
    bindControls();
    initScenarioGrids();
    renderFAQ('template-structure');
    renderValidation([{ type: 'info', text: 'Upload the official template or load the example workbook to begin.' }]);
    updateStatus();
    renderSchemaSummary();
    renderPreviewTable();
    updateAssumptionsBox();
    renderReportPreview();
  }

  function bindTabs() {
    $$('.tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    $$('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.goto));
    });
  }

  function switchTab(tabName) {
    $$('.tab').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $$('.tab-panel').forEach((panel) => {
      const active = panel.dataset.panel === tabName;
      panel.classList.toggle('active', active);
      panel.hidden = !active;
    });
  }

  function bindControls() {
    $('btnReset').addEventListener('click', resetTool);
    $('fileInput').addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      await handleUploadedFile(file);
    });
    $('btnLoadExample').addEventListener('click', loadExampleWorkbook);
    ['grainPrice', 'analysisYears', 'discountMode', 'initialRate', 'laterRate', 'switchYear'].forEach((id) => {
      $(id).addEventListener('input', syncSettingsFromInputs);
      $(id).addEventListener('change', syncSettingsFromInputs);
    });
    $('controlSelect').addEventListener('change', () => {
      STATE.controlKey = $('controlSelect').value || '';
      updateStatus('Control treatment updated. Rerun the analysis to refresh results.');
    });
    $('btnRunAnalysis').addEventListener('click', runAnalysis);
    $('btnRunSensitivity').addEventListener('click', runSensitivity);
    $('btnPreviewReport').addEventListener('click', renderReportPreview);
    $('btnDownloadReport').addEventListener('click', downloadReport);
    $$('.toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('.toggle').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        STATE.mode = btn.dataset.mode;
        updateComparisonView();
      });
    });
    $('selectTreatmentA').addEventListener('change', () => {
      STATE.treatmentA = $('selectTreatmentA').value;
      updateComparisonView();
    });
    $('selectTreatmentB').addEventListener('change', () => {
      STATE.treatmentB = $('selectTreatmentB').value;
      updateComparisonView();
    });
    $$('.chip').forEach((chip) => chip.addEventListener('click', () => renderFAQ(chip.dataset.faq)));
  }

  function initScenarioGrids() {
    const labels = [
      ['Label', 'label', 'text'],
      ['Grain price ($/t)', 'grainPrice', 'number'],
      ['Initial rate (%)', 'initialRate', 'number'],
      ['Later rate (%)', 'laterRate', 'number'],
      ['Switch year', 'switchYear', 'number'],
      ['Benefit adjustment (%)', 'benefitMultiplier', 'number'],
      ['Cost adjustment (%)', 'costMultiplier', 'number']
    ];

    $$('.scenario-grid').forEach((grid, idx) => {
      const scenarioIndex = idx;
      labels.forEach(([label, key, type]) => {
        const field = document.createElement('div');
        field.className = 'field';
        const inputId = `scenario_${scenarioIndex}_${key}`;
        field.innerHTML = `
          <label class="label" for="${inputId}">${label}</label>
          <input id="${inputId}" type="${type}" ${key === 'label' ? '' : 'step="0.1"'} />
        `;
        grid.appendChild(field);
        const input = field.querySelector('input');
        input.value = STATE.scenarios[scenarioIndex][key];
        input.addEventListener('input', () => {
          STATE.scenarios[scenarioIndex][key] = type === 'number' ? toNumber(input.value) : input.value;
        });
      });
    });
  }

  function resetTool() {
    STATE.fileName = 'None';
    STATE.headers = [];
    STATE.rows = [];
    STATE.groups = [];
    STATE.analysis = null;
    STATE.controlKey = '';
    STATE.treatmentA = '';
    STATE.treatmentB = '';
    $('fileInput').value = '';
    $('controlSelect').innerHTML = '';
    $('selectTreatmentA').innerHTML = '';
    $('selectTreatmentB').innerHTML = '';
    renderValidation([{ type: 'info', text: 'Tool reset. Upload a workbook or load the example workbook to continue.' }]);
    renderSchemaSummary();
    renderPreviewTable();
    renderLeaderboard([]);
    renderReportPreview();
    updateStatus('Tool reset. No workbook is currently loaded.');
  }

  function syncSettingsFromInputs() {
    STATE.settings = {
      grainPrice: toNumber($('grainPrice').value),
      years: Math.max(1, Math.round(toNumber($('analysisYears').value) || 1)),
      mode: $('discountMode').value,
      initialRate: toNumber($('initialRate').value),
      laterRate: toNumber($('laterRate').value),
      switchYear: Math.max(1, Math.round(toNumber($('switchYear').value) || 1))
    };
    updateAssumptionsBox();
  }

  async function loadExampleWorkbook() {
    try {
      updateStatus('Loading the example workbook...');
      const response = await fetch('soil_crc_bca_example_filled_template.xlsx');
      if (!response.ok) throw new Error('Could not fetch the example workbook.');
      const arrayBuffer = await response.arrayBuffer();
      await loadFromArrayBuffer(arrayBuffer, 'soil_crc_bca_example_filled_template.xlsx');
      updateStatus('Example workbook loaded successfully. Review the detected control and run the analysis.');
      switchTab('data');
    } catch (error) {
      renderValidation([{ type: 'error', text: error.message || 'Could not load the example workbook.' }]);
      updateStatus('Could not load the example workbook.');
    }
  }

  async function handleUploadedFile(file) {
    try {
      updateStatus(`Reading ${file.name}...`);
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) {
        const arrayBuffer = await file.arrayBuffer();
        await loadFromArrayBuffer(arrayBuffer, file.name);
      } else {
        const text = await file.text();
        loadFromDelimitedText(text, file.name);
      }
      updateStatus(`${file.name} loaded successfully. Review the validation messages and run the analysis.`);
      switchTab('data');
    } catch (error) {
      console.error(error);
      renderValidation([{ type: 'error', text: 'Could not read the uploaded file. Please use the official template and make sure the workbook is not corrupted.' }]);
      updateStatus('Could not read the uploaded file.');
    }
  }

  async function loadFromArrayBuffer(arrayBuffer, fileName) {
    const workbookData = await parseXlsxArrayBuffer(arrayBuffer);
    loadRows(workbookData.headers, workbookData.rows, fileName, workbookData.sheetName);
  }

  function loadFromDelimitedText(text, fileName) {
    const delimiter = fileName.toLowerCase().endsWith('.tsv') ? '\t' : detectDelimiter(text);
    const matrix = parseDelimited(text, delimiter);
    const headers = (matrix[0] || []).map((h) => String(h || '').trim());
    const rows = matrix.slice(1).map((cells) => objectFromHeaders(headers, cells));
    loadRows(headers, rows, fileName, 'Flat file');
  }

  function loadRows(headers, rawRows, fileName, sheetName) {
    STATE.fileName = fileName;
    STATE.headers = headers;
    STATE.rows = cleanRows(rawRows);
    STATE.groups = aggregateRows(STATE.rows);
    STATE.controlKey = detectControlKey(STATE.groups) || (STATE.groups[0] ? STATE.groups[0].key : '');
    populateSelects();
    updateStatus(`${fileName} loaded from ${sheetName}. ${STATE.rows.length} rows detected.`);
    renderValidation(buildValidationMessages(headers, STATE.rows, STATE.groups));
    renderSchemaSummary(sheetName);
    renderPreviewTable();
    updateAssumptionsBox();
  }

  function buildValidationMessages(headers, rows, groups) {
    const messages = [];
    const missing = [];
    ['treatmentId', 'amendmentName', 'yield', 'totalCost'].forEach((field) => {
      if (!resolveHeader(headers, FIELD_ALIASES[field])) missing.push(field);
    });
    if (missing.length) {
      messages.push({ type: 'error', text: `Missing key fields: ${missing.join(', ')}.` });
    } else {
      messages.push({ type: 'info', text: 'Key trial fields required for the BCA workflow were detected successfully.' });
    }
    if (!rows.length) messages.push({ type: 'error', text: 'No data rows were found in the uploaded file.' });
    if (groups.length < 2) messages.push({ type: 'warn', text: 'At least one control and one treatment are needed for comparative results.' });
    const controlGroup = groups.find((g) => g.key === STATE.controlKey);
    if (!controlGroup) {
      messages.push({ type: 'warn', text: 'No control treatment could be confirmed yet. Select the correct control manually if needed.' });
    } else {
      messages.push({ type: 'info', text: `Detected control treatment: ${controlGroup.displayName}.` });
    }
    const emptyYieldCount = rows.filter((r) => !isFiniteNumber(r._yield)).length;
    const emptyCostCount = rows.filter((r) => !isFiniteNumber(r._cost)).length;
    if (emptyYieldCount) messages.push({ type: 'warn', text: `${emptyYieldCount} row(s) have missing or non-numeric yield values.` });
    if (emptyCostCount) messages.push({ type: 'warn', text: `${emptyCostCount} row(s) have missing or non-numeric total cost values.` });
    return messages;
  }

  function renderValidation(messages) {
    const box = $('validationBox');
    box.innerHTML = '';
    messages.forEach((msg) => {
      const div = document.createElement('div');
      div.className = `msg ${msg.type}`;
      div.textContent = msg.text;
      box.appendChild(div);
    });
  }

  function renderSchemaSummary(sheetName = '') {
    const required = ['Treatment ID', 'Amendment Name', 'Crop_yield_t_ha', 'Total Farm Costs_per_ha'];
    const found = required.filter((name) => resolveHeader(STATE.headers, [name]));
    const missing = required.filter((name) => !resolveHeader(STATE.headers, [name]));
    $('schemaSummary').innerHTML = `
      <p><strong>Source sheet:</strong> ${escapeHtml(sheetName || '-')}</p>
      <p><strong>Columns detected:</strong> ${STATE.headers.length}</p>
      <p><strong>Required columns found:</strong> ${found.length ? found.map(escapeHtml).join(', ') : 'None'}</p>
      <p><strong>Missing required columns:</strong> ${missing.length ? missing.map(escapeHtml).join(', ') : 'None'}</p>
    `;
  }

  function renderPreviewTable() {
    const head = $('previewTable').querySelector('thead');
    const body = $('previewTable').querySelector('tbody');
    head.innerHTML = '';
    body.innerHTML = '';

    if (!STATE.headers.length) {
      head.innerHTML = '<tr><th>No data loaded</th></tr>';
      return;
    }

    const previewHeaders = STATE.headers.slice(0, 8);
    const headRow = document.createElement('tr');
    previewHeaders.forEach((header) => {
      const th = document.createElement('th');
      th.textContent = header;
      headRow.appendChild(th);
    });
    head.appendChild(headRow);

    STATE.rows.slice(0, 10).forEach((row) => {
      const tr = document.createElement('tr');
      previewHeaders.forEach((header) => {
        const td = document.createElement('td');
        const value = row._raw[header];
        td.textContent = value === undefined || value === null ? '' : String(value);
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
  }

  function populateSelects() {
    const controlSelect = $('controlSelect');
    const selectA = $('selectTreatmentA');
    const selectB = $('selectTreatmentB');
    [controlSelect, selectA, selectB].forEach((select) => (select.innerHTML = ''));

    STATE.groups.forEach((group) => {
      const option = new Option(group.displayName, group.key);
      controlSelect.add(option.cloneNode(true));
      selectA.add(option.cloneNode(true));
      selectB.add(option.cloneNode(true));
    });

    if (STATE.controlKey) controlSelect.value = STATE.controlKey;
    const nonControl = STATE.groups.filter((g) => g.key !== STATE.controlKey);
    STATE.treatmentA = STATE.treatmentA && STATE.groups.some((g) => g.key === STATE.treatmentA)
      ? STATE.treatmentA
      : (nonControl[0] ? nonControl[0].key : (STATE.groups[0] ? STATE.groups[0].key : ''));
    STATE.treatmentB = STATE.treatmentB && STATE.groups.some((g) => g.key === STATE.treatmentB)
      ? STATE.treatmentB
      : (nonControl[1] ? nonControl[1].key : (nonControl[0] ? nonControl[0].key : ''));
    if (STATE.treatmentA) selectA.value = STATE.treatmentA;
    if (STATE.treatmentB) selectB.value = STATE.treatmentB;
    updateMeta();
  }

  function updateMeta() {
    $('metaFile').textContent = STATE.fileName;
    $('metaRows').textContent = String(STATE.rows.length);
    $('metaTreatments').textContent = String(STATE.groups.length);
    $('metaControls').textContent = String(STATE.rows.filter((r) => r._controlFlag).length);
  }

  function updateStatus(message) {
    $('statusText').textContent = message || $('statusText').textContent;
    updateMeta();
  }

  function updateAssumptionsBox() {
    syncSettingsFromInputs();
    const schedule = buildDiscountSchedule(STATE.settings);
    const df = discountFactor(schedule);
    $('assumptionsBox').innerHTML = `
      <p><strong>Grain price:</strong> ${fmtMoney(STATE.settings.grainPrice)} per tonne</p>
      <p><strong>Analysis horizon:</strong> ${STATE.settings.years} years</p>
      <p><strong>Discounting mode:</strong> ${titleCase(STATE.settings.mode)}</p>
      <p><strong>Rate schedule:</strong> ${schedule.map((rate, idx) => `Year ${idx + 1}: ${fmtPercent(rate)}`).join(' · ')}</p>
      <p><strong>Discount factor sum:</strong> ${fmtNumber(df, 3)}</p>
    `;
  }

  function runAnalysis() {
    if (!STATE.rows.length || !STATE.groups.length) {
      renderValidation([{ type: 'error', text: 'No usable data is loaded yet. Upload the official template or load the example workbook first.' }]);
      switchTab('data');
      return;
    }
    syncSettingsFromInputs();

    const schedule = buildDiscountSchedule(STATE.settings);
    const df = discountFactor(schedule);
    const control = STATE.groups.find((g) => g.key === STATE.controlKey);
    if (!control) {
      renderValidation([{ type: 'error', text: 'A control treatment is required before analysis can run.' }]);
      switchTab('data');
      return;
    }

    const results = STATE.groups.map((group) => computeMetrics(group, STATE.settings.grainPrice, df, 1, 1));
    const byKey = Object.fromEntries(results.map((result) => [result.key, result]));
    const controlResult = byKey[control.key];

    results.forEach((result) => {
      result.deltaNpvVsControl = controlResult ? result.npv - controlResult.npv : null;
      result.deltaBenefitsVsControl = controlResult ? result.pvBenefits - controlResult.pvBenefits : null;
      result.deltaCostsVsControl = controlResult ? result.pvCosts - controlResult.pvCosts : null;
    });

    results.sort((a, b) => (b.npv || -Infinity) - (a.npv || -Infinity));

    STATE.analysis = {
      results,
      byKey,
      controlResult,
      discountFactor: df,
      schedule
    };

    renderLeaderboard(results);
    updateComparisonView();
    renderReportPreview();
    updateStatus('Analysis completed. Review the comparison, ranking, and report tabs.');
    switchTab('results');
  }

  function updateComparisonView() {
    if (!STATE.analysis) {
      clearKpis();
      $('comparisonSummary').innerHTML = '<p>Run the analysis to populate the comparison view.</p>';
      $('comparisonWarning').hidden = true;
      $('replicateSummary').innerHTML = '';
      renderReportPreview();
      return;
    }

    const resultA = STATE.analysis.byKey[STATE.treatmentA];
    const resultB = STATE.analysis.byKey[STATE.treatmentB];
    const control = STATE.analysis.controlResult;
    const warning = $('comparisonWarning');

    if (STATE.mode === 'sidebyside' && STATE.treatmentA && STATE.treatmentA === STATE.treatmentB) {
      warning.hidden = false;
      warning.textContent = 'Please select two different treatments for side-by-side comparison.';
    } else {
      warning.hidden = true;
      warning.textContent = '';
    }

    if (STATE.mode === 'control') {
      setKpiLabels(KPI_LABELS);
      if (!resultA || !control) return;
      $('kpiBenefits').textContent = fmtMoney(resultA.pvBenefits);
      $('kpiCosts').textContent = fmtMoney(resultA.pvCosts);
      $('kpiNpv').textContent = fmtMoney(resultA.npv);
      $('kpiBcr').textContent = fmtRatio(resultA.bcr);
      $('kpiGpm').textContent = fmtPercent(resultA.gpm, 1);
      $('kpiRows').textContent = String(resultA.rowsUsed);
      $('comparisonSummary').innerHTML = `
        <p><strong>${escapeHtml(resultA.displayName)}</strong> is being compared with the control <strong>${escapeHtml(control.displayName)}</strong>.</p>
        <p>The selected treatment has a present value benefit of <strong>${fmtMoney(resultA.pvBenefits)}</strong>, a present value cost of <strong>${fmtMoney(resultA.pvCosts)}</strong>, and a net present value of <strong>${fmtMoney(resultA.npv)}</strong>.</p>
        <p>Relative to the control, the difference in net present value is <strong>${fmtMoney(resultA.deltaNpvVsControl)}</strong>.</p>
      `;
      $('replicateSummary').innerHTML = replicateBlock(resultA);
    } else {
      setKpiLabels({
        benefits: 'Difference in PV benefits',
        costs: 'Difference in PV costs',
        npv: 'Difference in NPV',
        bcr: 'BCR: Treatment A',
        gpm: 'BCR: Treatment B',
        rows: 'Rows used (A | B)'
      });
      if (!resultA || !resultB || STATE.treatmentA === STATE.treatmentB) {
        clearKpis();
        $('comparisonSummary').innerHTML = '<p>Select two different treatments to compare them side by side.</p>';
        $('replicateSummary').innerHTML = '';
        renderReportPreview();
        return;
      }
      $('kpiBenefits').textContent = fmtMoney(resultA.pvBenefits - resultB.pvBenefits);
      $('kpiCosts').textContent = fmtMoney(resultA.pvCosts - resultB.pvCosts);
      $('kpiNpv').textContent = fmtMoney(resultA.npv - resultB.npv);
      $('kpiBcr').textContent = fmtRatio(resultA.bcr);
      $('kpiGpm').textContent = fmtRatio(resultB.bcr);
      $('kpiRows').textContent = `${resultA.rowsUsed} | ${resultB.rowsUsed}`;
      $('comparisonSummary').innerHTML = `
        <p><strong>${escapeHtml(resultA.displayName)}</strong> is being compared directly with <strong>${escapeHtml(resultB.displayName)}</strong>.</p>
        <p>Treatment A net present value: <strong>${fmtMoney(resultA.npv)}</strong>. Treatment B net present value: <strong>${fmtMoney(resultB.npv)}</strong>.</p>
        <p>The NPV gap between Treatment A and Treatment B is <strong>${fmtMoney(resultA.npv - resultB.npv)}</strong>.</p>
      `;
      $('replicateSummary').innerHTML = `${replicateBlock(resultA)}<hr /><br/>${replicateBlock(resultB)}`;
    }
    renderReportPreview();
  }

  function setKpiLabels(map) {
    const cards = $$('#kpiGrid .kpi-card');
    cards[0].querySelector('.kpi-label').textContent = map.benefits;
    cards[1].querySelector('.kpi-label').textContent = map.costs;
    cards[2].querySelector('.kpi-label').textContent = map.npv;
    cards[3].querySelector('.kpi-label').textContent = map.bcr;
    cards[4].querySelector('.kpi-label').textContent = map.gpm;
    cards[5].querySelector('.kpi-label').textContent = map.rows;
  }

  function clearKpis() {
    ['kpiBenefits', 'kpiCosts', 'kpiNpv', 'kpiBcr', 'kpiGpm', 'kpiRows'].forEach((id) => { $(id).textContent = '-'; });
    setKpiLabels(KPI_LABELS);
  }

  function renderLeaderboard(results) {
    const table = $('leaderboardTable');
    const thead = table.querySelector('thead');
    const tbody = table.querySelector('tbody');
    thead.innerHTML = '';
    tbody.innerHTML = '';
    if (!results.length) {
      thead.innerHTML = '<tr><th>No ranking available</th></tr>';
      return;
    }
    thead.innerHTML = `
      <tr>
        <th>Rank</th>
        <th>Treatment</th>
        <th>Average yield (t/ha)</th>
        <th>Average total cost ($/ha)</th>
        <th>PV benefits</th>
        <th>PV costs</th>
        <th>NPV</th>
        <th>BCR</th>
        <th>Difference vs control</th>
      </tr>
    `;
    results.forEach((result, index) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${index + 1}</td>
        <td>${escapeHtml(result.displayName)}</td>
        <td>${fmtNumber(result.avgYield, 2)}</td>
        <td>${fmtMoney(result.avgCost)}</td>
        <td>${fmtMoney(result.pvBenefits)}</td>
        <td>${fmtMoney(result.pvCosts)}</td>
        <td>${fmtMoney(result.npv)}</td>
        <td>${fmtRatio(result.bcr)}</td>
        <td>${fmtMoney(result.deltaNpvVsControl)}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function runSensitivity() {
    if (!STATE.analysis) {
      switchTab('results');
      return;
    }
    const table = $('sensitivityTable');
    const thead = table.querySelector('thead');
    const tbody = table.querySelector('tbody');
    const base = computeScenarioRow('Base case', {
      grainPrice: STATE.settings.grainPrice,
      initialRate: STATE.settings.initialRate,
      laterRate: STATE.settings.laterRate,
      switchYear: STATE.settings.switchYear,
      benefitMultiplier: 100,
      costMultiplier: 100
    });
    const rows = [base].concat(STATE.scenarios.map((scenario) => computeScenarioRow(scenario.label, scenario)));

    thead.innerHTML = `
      <tr>
        <th>Scenario</th>
        <th>Grain price</th>
        <th>Rate schedule</th>
        <th>Benefit adj.</th>
        <th>Cost adj.</th>
        <th>Selected comparison outcome</th>
      </tr>
    `;
    tbody.innerHTML = '';
    rows.forEach((row) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${escapeHtml(row.label)}</td>
        <td>${fmtMoney(row.grainPrice)}</td>
        <td>${escapeHtml(row.scheduleText)}</td>
        <td>${fmtPercent(row.benefitMultiplier / 100, 0)}</td>
        <td>${fmtPercent(row.costMultiplier / 100, 0)}</td>
        <td>${escapeHtml(row.outcome)}</td>
      `;
      tbody.appendChild(tr);
    });
    switchTab('sensitivity');
  }

  function computeScenarioRow(label, scenario) {
    const settings = {
      grainPrice: toNumber(scenario.grainPrice),
      years: STATE.settings.years,
      mode: STATE.settings.mode,
      initialRate: toNumber(scenario.initialRate),
      laterRate: toNumber(scenario.laterRate),
      switchYear: Math.max(1, Math.round(toNumber(scenario.switchYear) || 1))
    };
    const schedule = buildDiscountSchedule(settings);
    const df = discountFactor(schedule);
    const benefitMultiplier = toNumber(scenario.benefitMultiplier) / 100;
    const costMultiplier = toNumber(scenario.costMultiplier) / 100;

    const byKey = {};
    STATE.groups.forEach((group) => {
      byKey[group.key] = computeMetrics(group, settings.grainPrice, df, benefitMultiplier, costMultiplier);
    });

    const a = byKey[STATE.treatmentA];
    const b = byKey[STATE.treatmentB];
    const control = byKey[STATE.controlKey];
    let outcome = 'No comparison available.';
    if (STATE.mode === 'control' && a && control) {
      outcome = `${a.displayName}: NPV ${fmtMoney(a.npv)}, difference vs control ${fmtMoney(a.npv - control.npv)}`;
    } else if (a && b && STATE.treatmentA !== STATE.treatmentB) {
      outcome = `${a.displayName} vs ${b.displayName}: NPV gap ${fmtMoney(a.npv - b.npv)}`;
    }
    return {
      label,
      grainPrice: settings.grainPrice,
      benefitMultiplier: toNumber(scenario.benefitMultiplier),
      costMultiplier: toNumber(scenario.costMultiplier),
      scheduleText: schedule.map((r, idx) => `Y${idx + 1}:${fmtPercent(r)}`).join(' '),
      outcome
    };
  }

  function renderReportPreview() {
    const container = $('reportPreview');
    if (!STATE.analysis) {
      container.innerHTML = '<p class="muted">Run the analysis to generate the report preview.</p>';
      return;
    }
    const topFive = STATE.analysis.results.slice(0, 5);
    const control = STATE.analysis.controlResult;
    const resultA = STATE.analysis.byKey[STATE.treatmentA];
    const resultB = STATE.analysis.byKey[STATE.treatmentB];
    const reportTitle = STATE.mode === 'control'
      ? `${resultA ? resultA.displayName : 'Selected treatment'} compared with ${control ? control.displayName : 'control'}`
      : `${resultA ? resultA.displayName : 'Treatment A'} compared with ${resultB ? resultB.displayName : 'Treatment B'}`;

    let metricsBlock = '<p>No comparison selected.</p>';
    if (STATE.mode === 'control' && resultA && control) {
      metricsBlock = `
        <div class="report-grid">
          <div class="report-tile"><div class="label">Present value of benefits</div><div class="value">${fmtMoney(resultA.pvBenefits)}</div></div>
          <div class="report-tile"><div class="label">Present value of costs</div><div class="value">${fmtMoney(resultA.pvCosts)}</div></div>
          <div class="report-tile"><div class="label">Net present value</div><div class="value">${fmtMoney(resultA.npv)}</div></div>
          <div class="report-tile"><div class="label">Benefit-cost ratio</div><div class="value">${fmtRatio(resultA.bcr)}</div></div>
          <div class="report-tile"><div class="label">Gross profit margin</div><div class="value">${fmtPercent(resultA.gpm, 1)}</div></div>
          <div class="report-tile"><div class="label">Difference vs control</div><div class="value">${fmtMoney(resultA.deltaNpvVsControl)}</div></div>
        </div>
        <p><strong>${escapeHtml(resultA.displayName)}</strong> is compared with control <strong>${escapeHtml(control.displayName)}</strong> using the currently selected assumptions.</p>
      `;
    } else if (resultA && resultB && STATE.treatmentA !== STATE.treatmentB) {
      metricsBlock = `
        <div class="report-grid">
          <div class="report-tile"><div class="label">${escapeHtml(resultA.displayName)} NPV</div><div class="value">${fmtMoney(resultA.npv)}</div></div>
          <div class="report-tile"><div class="label">${escapeHtml(resultB.displayName)} NPV</div><div class="value">${fmtMoney(resultB.npv)}</div></div>
          <div class="report-tile"><div class="label">NPV gap</div><div class="value">${fmtMoney(resultA.npv - resultB.npv)}</div></div>
          <div class="report-tile"><div class="label">${escapeHtml(resultA.displayName)} BCR</div><div class="value">${fmtRatio(resultA.bcr)}</div></div>
          <div class="report-tile"><div class="label">${escapeHtml(resultB.displayName)} BCR</div><div class="value">${fmtRatio(resultB.bcr)}</div></div>
          <div class="report-tile"><div class="label">Rows used</div><div class="value">${resultA.rowsUsed} | ${resultB.rowsUsed}</div></div>
        </div>
        <p><strong>${escapeHtml(resultA.displayName)}</strong> and <strong>${escapeHtml(resultB.displayName)}</strong> are compared directly under the same assumptions.</p>
      `;
    }

    container.innerHTML = `
      <div class="report-document">
        <h1>SOIL CRC Benefit-Cost Analysis Report</h1>
        <p class="muted">File: ${escapeHtml(STATE.fileName)}</p>
        <h2>${escapeHtml(reportTitle)}</h2>
        ${metricsBlock}
        <h2>Assumptions used</h2>
        <p>Grain price: ${fmtMoney(STATE.settings.grainPrice)} per tonne. Analysis horizon: ${STATE.settings.years} years. Discounting mode: ${escapeHtml(titleCase(STATE.settings.mode))}. Initial rate: ${fmtPercent(STATE.settings.initialRate / 100)}. Later rate: ${fmtPercent(STATE.settings.laterRate / 100)}. Switch year: ${STATE.settings.switchYear}.</p>
        <h2>Top treatment ranking</h2>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr><th>Rank</th><th>Treatment</th><th>NPV</th><th>BCR</th><th>Difference vs control</th></tr>
            </thead>
            <tbody>
              ${topFive.map((row, index) => `
                <tr>
                  <td>${index + 1}</td>
                  <td>${escapeHtml(row.displayName)}</td>
                  <td>${fmtMoney(row.npv)}</td>
                  <td>${fmtRatio(row.bcr)}</td>
                  <td>${fmtMoney(row.deltaNpvVsControl)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function downloadReport() {
    if (!STATE.analysis) return;
    const html = `
      <!doctype html>
      <html lang="en">
      <head>
        <meta charset="utf-8"/>
        <title>SOIL CRC BCA Report</title>
        <style>
          body{font-family:Inter,Arial,sans-serif;margin:24px;color:#17311c;background:#fff;line-height:1.55}
          h1,h2{line-height:1.2}
          .muted{color:#5f6f63}
          .table{width:100%;border-collapse:collapse;font-size:14px}
          .table th,.table td{padding:10px 12px;border:1px solid #d9e5d8;text-align:left;vertical-align:top}
          .table th{background:#f0f6ef}
          .report-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:16px 0}
          .report-tile{border:1px solid #d9e5d8;border-radius:12px;padding:12px;background:#fafdf9}
          .report-tile .label{font-size:12px;color:#5f6f63}
          .report-tile .value{font-size:18px;font-weight:700;margin-top:4px}
          .table-wrap{overflow:auto}
          @media print{body{margin:0.5in}.report-grid{break-inside:avoid}}
        </style>
      </head>
      <body>
        ${$('reportPreview').innerHTML}
      </body>
      </html>
    `;
    downloadBlob('soil_crc_bca_report.html', html, 'text/html;charset=utf-8');
  }

  function renderFAQ(key) {
    $('faqAnswer').textContent = FAQ[key] || '';
  }

  function aggregateRows(rows) {
    const map = new Map();
    rows.forEach((row) => {
      const treatmentId = stringValue(row._treatmentId) || stringValue(row._amendmentName) || 'Unlabelled treatment';
      const amendmentName = stringValue(row._amendmentName) || treatmentId;
      const displayName = row._treatmentId && row._amendmentName
        ? `${row._treatmentId} — ${row._amendmentName}`
        : amendmentName;
      const key = `${treatmentId}||${amendmentName}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          treatmentId,
          amendmentName,
          practiceLabel: stringValue(row._practiceLabel),
          displayName,
          rows: []
        });
      }
      map.get(key).rows.push(row);
    });

    return Array.from(map.values()).map((group) => {
      const validYield = group.rows.map((r) => r._yield).filter(isFiniteNumber);
      const validCost = group.rows.map((r) => r._cost).filter(isFiniteNumber);
      return {
        ...group,
        avgYield: validYield.length ? mean(validYield) : null,
        avgCost: validCost.length ? mean(validCost) : null,
        rowsUsed: group.rows.length
      };
    });
  }

  function detectControlKey(groups) {
    if (!groups.length) return '';
    const candidate = groups.find((group) => {
      const label = `${group.treatmentId} ${group.amendmentName} ${group.practiceLabel}`.toLowerCase();
      return /^t0+$/i.test(group.treatmentId) || label.includes('control') || label.includes('no change');
    });
    return candidate ? candidate.key : groups[0].key;
  }

  function computeMetrics(group, grainPrice, df, benefitMultiplier = 1, costMultiplier = 1) {
    const avgYield = isFiniteNumber(group.avgYield) ? group.avgYield : 0;
    const avgCost = isFiniteNumber(group.avgCost) ? group.avgCost : 0;
    const annualBenefits = avgYield * grainPrice * benefitMultiplier;
    const annualCosts = avgCost * costMultiplier;
    const pvBenefits = annualBenefits * df;
    const pvCosts = annualCosts * df;
    const npv = pvBenefits - pvCosts;
    const bcr = pvCosts !== 0 ? pvBenefits / pvCosts : null;
    const gpm = pvBenefits !== 0 ? ((pvBenefits - pvCosts) / pvBenefits) * 100 : null;
    return {
      key: group.key,
      displayName: group.displayName,
      treatmentId: group.treatmentId,
      amendmentName: group.amendmentName,
      practiceLabel: group.practiceLabel,
      avgYield,
      avgCost,
      annualBenefits,
      annualCosts,
      pvBenefits,
      pvCosts,
      npv,
      bcr,
      gpm,
      rowsUsed: group.rowsUsed,
      rows: group.rows
    };
  }

  function replicateBlock(result) {
    const list = result.rows.map((row) => {
      const rep = row._replicateId || '-';
      return `<li>Replicate ${escapeHtml(String(rep))}: yield ${fmtNumber(row._yield, 2)} t/ha; total cost ${fmtMoney(row._cost)} per ha</li>`;
    }).join('');
    return `
      <p><strong>${escapeHtml(result.displayName)}</strong></p>
      <p>Average yield: ${fmtNumber(result.avgYield, 2)} t/ha. Average total cost: ${fmtMoney(result.avgCost)} per ha.</p>
      <ul class="workflow-list">${list}</ul>
    `;
  }

  function cleanRows(rawRows) {
    const headerMap = {
      treatmentId: resolveHeader(Object.keys(rawRows[0] || {}), FIELD_ALIASES.treatmentId),
      replicateId: resolveHeader(Object.keys(rawRows[0] || {}), FIELD_ALIASES.replicateId),
      amendmentName: resolveHeader(Object.keys(rawRows[0] || {}), FIELD_ALIASES.amendmentName),
      practiceLabel: resolveHeader(Object.keys(rawRows[0] || {}), FIELD_ALIASES.practiceLabel),
      yield: resolveHeader(Object.keys(rawRows[0] || {}), FIELD_ALIASES.yield),
      totalCost: resolveHeader(Object.keys(rawRows[0] || {}), FIELD_ALIASES.totalCost)
    };

    return rawRows
      .map((row) => {
        const treatmentId = row[headerMap.treatmentId];
        const amendmentName = row[headerMap.amendmentName];
        const practiceLabel = row[headerMap.practiceLabel];
        const controlText = `${stringValue(treatmentId)} ${stringValue(amendmentName)} ${stringValue(practiceLabel)}`.toLowerCase();
        return {
          _raw: row,
          _treatmentId: stringValue(treatmentId),
          _replicateId: row[headerMap.replicateId],
          _amendmentName: stringValue(amendmentName),
          _practiceLabel: stringValue(practiceLabel),
          _yield: toNumber(row[headerMap.yield]),
          _cost: toNumber(row[headerMap.totalCost]),
          _controlFlag: /^t0+$/i.test(stringValue(treatmentId)) || controlText.includes('control') || controlText.includes('no change')
        };
      })
      .filter((row) => Object.values(row._raw).some((value) => String(value ?? '').trim() !== ''));
  }

  function resolveHeader(headers, aliases) {
    if (!headers || !headers.length) return '';
    const cleaned = headers.map((h) => String(h || '').trim());
    const aliasSet = aliases.map((alias) => normalize(alias));
    const match = cleaned.find((header) => aliasSet.includes(normalize(header)));
    return match || '';
  }

  function normalize(value) {
    return String(value || '').trim().toLowerCase().replace(/[\s_]+/g, ' ');
  }

  function buildDiscountSchedule(settings) {
    const years = Math.max(1, settings.years);
    const initial = (toNumber(settings.initialRate) || 0) / 100;
    const later = (toNumber(settings.laterRate) || 0) / 100;
    const switchYear = Math.max(1, Math.round(toNumber(settings.switchYear) || 1));
    return Array.from({ length: years }, (_, index) => {
      const year = index + 1;
      if (settings.mode === 'constant') return initial;
      if (settings.mode === 'increasing') return year < switchYear ? initial : later;
      return year < switchYear ? initial : later;
    });
  }

  function discountFactor(schedule) {
    let factor = 0;
    let cumulative = 1;
    schedule.forEach((rate) => {
      cumulative *= (1 + rate);
      factor += 1 / cumulative;
    });
    return factor;
  }

  async function parseXlsxArrayBuffer(arrayBuffer) {
    const zip = await JSZip.loadAsync(arrayBuffer);
    const workbookXml = await readZipText(zip, 'xl/workbook.xml');
    const relsXml = await readZipText(zip, 'xl/_rels/workbook.xml.rels');
    const workbookDoc = parseXml(workbookXml);
    const relsDoc = parseXml(relsXml);

    const sheetNodes = Array.from(workbookDoc.getElementsByTagName('sheet'));
    const relMap = {};
    Array.from(relsDoc.getElementsByTagName('Relationship')).forEach((rel) => {
      relMap[rel.getAttribute('Id')] = rel.getAttribute('Target');
    });

    const preferredSheet = sheetNodes.find((sheet) => !/data[_ ]dictionary/i.test(sheet.getAttribute('name') || '')) || sheetNodes[0];
    if (!preferredSheet) throw new Error('No worksheet found in the uploaded workbook.');
    const relationId = preferredSheet.getAttribute('r:id') || preferredSheet.getAttribute('Id');
    const target = relMap[relationId];
    if (!target) throw new Error('The workbook could not be linked to a worksheet.');
    const sheetPath = normaliseSheetPath(target);

    const sharedStrings = await parseSharedStrings(zip);
    const sheetXml = await readZipText(zip, sheetPath);
    const sheetDoc = parseXml(sheetXml);
    const rowNodes = Array.from(sheetDoc.getElementsByTagName('row'));
    const matrix = [];

    rowNodes.forEach((rowNode) => {
      const rowIndex = Math.max(0, Number(rowNode.getAttribute('r')) - 1 || matrix.length);
      const row = [];
      Array.from(rowNode.getElementsByTagName('c')).forEach((cellNode) => {
        const ref = cellNode.getAttribute('r') || '';
        const colIndex = columnRefToIndex(ref);
        row[colIndex] = readCellValue(cellNode, sharedStrings);
      });
      matrix[rowIndex] = row;
    });

    const compactMatrix = matrix.filter((row) => row && row.some((cell) => String(cell ?? '').trim() !== ''));
    const headers = (compactMatrix[0] || []).map((value, index) => String(value ?? `Column ${index + 1}`).trim());
    const rows = compactMatrix.slice(1).map((cells) => objectFromHeaders(headers, cells));
    return {
      headers,
      rows,
      sheetName: preferredSheet.getAttribute('name') || 'Worksheet'
    };
  }

  async function parseSharedStrings(zip) {
    const sharedFile = zip.file('xl/sharedStrings.xml');
    if (!sharedFile) return [];
    const xml = await sharedFile.async('string');
    const doc = parseXml(xml);
    return Array.from(doc.getElementsByTagName('si')).map((node) => {
      const textNodes = Array.from(node.getElementsByTagName('t'));
      return textNodes.map((t) => t.textContent || '').join('');
    });
  }

  function readCellValue(cellNode, sharedStrings) {
    const type = cellNode.getAttribute('t');
    const vNode = cellNode.getElementsByTagName('v')[0];
    const value = vNode ? vNode.textContent : '';
    if (type === 's') return sharedStrings[Number(value)] ?? '';
    if (type === 'inlineStr') {
      const tNode = cellNode.getElementsByTagName('t')[0];
      return tNode ? tNode.textContent : '';
    }
    if (type === 'b') return value === '1';
    if (value === null || value === undefined || value === '') return '';
    const asNumber = Number(value);
    return Number.isFinite(asNumber) ? asNumber : value;
  }

  function parseXml(xmlString) {
    const doc = new DOMParser().parseFromString(xmlString, 'application/xml');
    const errorNode = doc.getElementsByTagName('parsererror')[0];
    if (errorNode) throw new Error('The workbook XML could not be parsed.');
    return doc;
  }

  function normaliseSheetPath(target) {
    let cleaned = target.replace(/^\/+/, '');
    if (!cleaned.startsWith('xl/')) cleaned = `xl/${cleaned.replace(/^\.?\//, '')}`;
    return cleaned;
  }

  async function readZipText(zip, path) {
    const file = zip.file(path);
    if (!file) throw new Error(`Missing workbook component: ${path}`);
    return file.async('string');
  }

  function columnRefToIndex(ref) {
    const letters = (ref.match(/[A-Z]+/i) || ['A'])[0].toUpperCase();
    let index = 0;
    for (let i = 0; i < letters.length; i += 1) {
      index = (index * 26) + (letters.charCodeAt(i) - 64);
    }
    return index - 1;
  }

  function objectFromHeaders(headers, cells) {
    const obj = {};
    headers.forEach((header, index) => {
      obj[header] = cells[index] ?? '';
    });
    return obj;
  }

  function parseDelimited(text, delimiter) {
    const rows = [];
    let row = [];
    let value = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i += 1) {
      const char = text[i];
      const next = text[i + 1];
      if (char === '"') {
        if (inQuotes && next === '"') {
          value += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        row.push(value);
        value = '';
      } else if ((char === '\n' || char === '\r') && !inQuotes) {
        if (char === '\r' && next === '\n') i += 1;
        row.push(value);
        rows.push(row);
        row = [];
        value = '';
      } else {
        value += char;
      }
    }
    row.push(value);
    rows.push(row);
    return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
  }

  function detectDelimiter(text) {
    const sample = text.split(/\r?\n/).slice(0, 5).join('\n');
    const tabs = (sample.match(/\t/g) || []).length;
    const commas = (sample.match(/,/g) || []).length;
    return tabs > commas ? '\t' : ',';
  }

  function titleCase(value) {
    return String(value || '').replace(/(^|\s)\S/g, (match) => match.toUpperCase());
  }

  function fmtMoney(value) {
    if (!isFiniteNumber(value)) return '-';
    return new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(value);
  }

  function fmtNumber(value, digits = 2) {
    if (!isFiniteNumber(value)) return '-';
    return Number(value).toFixed(digits);
  }

  function fmtRatio(value) {
    if (!isFiniteNumber(value)) return '-';
    return `${Number(value).toFixed(2)}x`;
  }

  function fmtPercent(value, digits = 1) {
    if (!isFiniteNumber(value)) return '-';
    const num = Math.abs(value) > 1.5 ? value : value * 100;
    return `${num.toFixed(digits)}%`;
  }

  function toNumber(value) {
    if (typeof value === 'number') return value;
    const cleaned = String(value ?? '').replace(/[$,%\s,]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : NaN;
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function stringValue(value) {
    return String(value ?? '').trim();
  }

  function mean(values) {
    return values.reduce((sum, val) => sum + val, 0) / values.length;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function downloadBlob(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  init();
})();
