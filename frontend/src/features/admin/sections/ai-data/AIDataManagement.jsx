import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Database,
  FilePlus2,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import DataLoader from '../../../../components/common/DataLoader';
import {
  createAIDocumentApi,
  createAITestCaseApi,
  deleteAIDocumentApi,
  deleteAITestCaseApi,
  getAIProhibitedTermsApi,
  getAIRuntimeInstructionsApi,
  getAIDocumentApi,
  createAITrainingExampleApi,
  deleteAITrainingExampleApi,
  getResearchStatusApi,
  importDatasetCsvApi,
  listAITrainingExamplesApi,
  listAIDocumentsApi,
  listAITestCasesApi,
  runAITestCaseApi,
  updateAIDocumentApi,
  updateAITrainingExampleApi,
  updateAIProhibitedTermsApi,
  updateAIRuntimeInstructionsApi,
  updateAITestCaseApi,
} from '../../aiDocuments.api';
import TTSVoiceManagement from './TTSVoiceManagement';
import './AIDataManagement.css';

const EMPTY_DOCUMENT = {
  source_name: '',
  source_uri: '',
  license: '',
  topic: '',
  language: 'zh',
  dataset_split: 'train',
  status: 'draft',
  content: '',
};

const EMPTY_TEST_CASE = {
  name: '',
  category: 'qa',
  input_text: '',
  expected_answer: '',
  rubric: '',
  dataset_split: 'test',
  source_name: '',
  source_uri: '',
  license: '',
  enabled: true,
};

function formatResearchMetric(value, digits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : '—';
}

const TEST_CATEGORIES = [
  'qa',
  'vocabulary',
  'grammar',
  'correction',
  'generation',
  'missing_evidence',
  'out_of_scope',
];

export default function AIDataManagement({ accessToken }) {
  const { t, i18n } = useTranslation();
  const [activeTab, setActiveTab] = useState('overview');
  const [documents, setDocuments] = useState([]);
  const [testCases, setTestCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_DOCUMENT);
  const [runningCaseId, setRunningCaseId] = useState(null);
  const [runResult, setRunResult] = useState(null);
  const [runtimeInstructions, setRuntimeInstructions] = useState('');
  const [trainingExamples, setTrainingExamples] = useState([]);
  const [trainingExamplesLoading, setTrainingExamplesLoading] = useState(false);
  const [trainingExampleForm, setTrainingExampleForm] = useState({
    question: '', answer_zh: '', answer_pinyin: '', answer_vi: '', enabled: true, sort_order: 0,
  });
  const [editingTrainingExampleId, setEditingTrainingExampleId] = useState(null);
  const [savingTrainingExample, setSavingTrainingExample] = useState(false);
  const [instructionsLoading, setInstructionsLoading] = useState(false);
  const [instructionsSaving, setInstructionsSaving] = useState(false);
  const [researchStatus, setResearchStatus] = useState(null);
  const [csvFile, setCsvFile] = useState(null);
  const [csvSource, setCsvSource] = useState('');
  const [csvLicense, setCsvLicense] = useState('');
  const [csvSplit, setCsvSplit] = useState('train');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState(null);
  const [prohibitedTerms, setProhibitedTerms] = useState('');
  const [termsLoading, setTermsLoading] = useState(false);
  const [termsSaving, setTermsSaving] = useState(false);
  const chartMotionRef = useRef(null);

  const isDocumentTab = activeTab === 'documents';
  const isOverviewTab = activeTab === 'overview';
  const isVoiceTab = activeTab === 'voices';
  const isInstructionsTab = activeTab === 'instructions';
  const isProhibitedTermsTab = activeTab === 'prohibitedTerms';
  const isCsvImportTab = activeTab === 'csvImport';
  const isSessionExpiredError = /phiên.*hết hạn/i.test(error || '');
  const items = isDocumentTab ? documents : testCases;

  const fetchItems = useCallback(async () => {
    if (isOverviewTab) {
      const [documentResult, testCaseResult, researchResult] = await Promise.all([
        listAIDocumentsApi(accessToken, { limit: 500 }),
        listAITestCasesApi(accessToken, { limit: 500 }),
        // Trạng thái nghiên cứu là dữ liệu bổ sung: lỗi không chặn tổng quan.
        getResearchStatusApi(accessToken).catch(() => null),
      ]);
      return {
        documents: documentResult.items,
        testCases: testCaseResult.items,
        researchStatus: researchResult,
      };
    }

    return activeTab === 'documents'
      ? listAIDocumentsApi(accessToken)
      : listAITestCasesApi(accessToken);
  }, [accessToken, activeTab, isOverviewTab]);

  useEffect(() => {
    if (isVoiceTab || isInstructionsTab || isProhibitedTermsTab || isCsvImportTab) {
      return undefined;
    }

    let active = true;
    fetchItems()
      .then((result) => {
        if (!active) return;
        if (isOverviewTab) {
          setDocuments(result.documents);
          setTestCases(result.testCases);
          setResearchStatus(result.researchStatus || null);
        } else if (activeTab === 'documents') {
          setDocuments(result.items);
        } else {
          setTestCases(result.items);
        }
        setError('');
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    activeTab,
    fetchItems,
    isCsvImportTab,
    isInstructionsTab,
    isOverviewTab,
    isProhibitedTermsTab,
    isVoiceTab,
  ]);

  useEffect(() => {
    if (!isInstructionsTab) return undefined;

    let active = true;
    getAIRuntimeInstructionsApi(accessToken)
      .then((result) => {
        if (active) {
          setRuntimeInstructions(result.content);
          setError('');
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setInstructionsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, isInstructionsTab]);

  useEffect(() => {
    if (!isInstructionsTab) return undefined;

    let active = true;
    setTrainingExamplesLoading(true);
    listAITrainingExamplesApi(accessToken)
      .then((result) => {
        if (active) setTrainingExamples(result.items);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setTrainingExamplesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, isInstructionsTab]);

  useEffect(() => {
    if (!isProhibitedTermsTab) return undefined;

    let active = true;
    getAIProhibitedTermsApi(accessToken)
      .then((result) => {
        if (active) {
          setProhibitedTerms(result.terms.join('\n'));
          setError('');
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setTermsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, isProhibitedTermsTab]);

  async function refreshItems() {
    if (isVoiceTab || isInstructionsTab || isProhibitedTermsTab) return;
    setLoading(true);
    setError('');
    try {
      const result = await fetchItems();
      if (isOverviewTab) {
        setDocuments(result.documents);
        setTestCases(result.testCases);
      } else if (isDocumentTab) {
        setDocuments(result.items);
      } else {
        setTestCases(result.items);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  function openCreateForm() {
    setEditingId(null);
    setForm(isDocumentTab ? { ...EMPTY_DOCUMENT } : { ...EMPTY_TEST_CASE });
    setError('');
    setFormOpen(true);
  }

  async function openEditForm(item) {
    setError('');
    try {
      const current = isDocumentTab
        ? await getAIDocumentApi(accessToken, item.id)
        : item;
      setEditingId(item.id);
      setForm(isDocumentTab ? {
        ...EMPTY_DOCUMENT,
        ...current,
        source_uri: current.source_uri || '',
        topic: current.topic || '',
      } : {
        ...EMPTY_TEST_CASE,
        ...current,
        source_uri: current.source_uri || '',
        expected_answer: current.expected_answer || '',
      });
      setFormOpen(true);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function closeForm() {
    if (saving) return;
    setFormOpen(false);
    setEditingId(null);
  }

  function updateField(event) {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({
      ...current,
      [name]: type === 'checkbox' ? checked : value,
    }));
  }

  async function handleSave(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (isDocumentTab) {
        const savedDocument = await (editingId
          ? updateAIDocumentApi(accessToken, editingId, form)
          : createAIDocumentApi(accessToken, form));
        const savedSummary = { ...savedDocument };
        delete savedSummary.content;
        setDocuments((currentDocuments) => (
          editingId
            ? currentDocuments.map((document) => (
              document.id === savedSummary.id ? savedSummary : document
            ))
            : [savedSummary, ...currentDocuments].slice(0, 100)
        ));
        setNotice(t('dashboard.admin.aiData.documentSaved'));
      } else {
        const saveTestCase = editingId
          ? updateAITestCaseApi(accessToken, editingId, form)
          : createAITestCaseApi(accessToken, form);
        await saveTestCase;
        setNotice(t('dashboard.admin.aiData.testSaved'));
      }
      setFormOpen(false);
      setEditingId(null);
      if (!isDocumentTab) await refreshItems();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item) {
    const confirmation = isDocumentTab
      ? t('dashboard.admin.aiData.confirmDeleteDocument', {
        name: item.source_name,
      })
      : t('dashboard.admin.aiData.confirmDeleteTest', {
        name: item.name,
      });
    if (!window.confirm(confirmation)) return;

    setError('');
    setNotice('');
    try {
      if (isDocumentTab) {
        await deleteAIDocumentApi(accessToken, item.id);
        setNotice(t('dashboard.admin.aiData.documentDeleted'));
      } else {
        await deleteAITestCaseApi(accessToken, item.id);
        setNotice(t('dashboard.admin.aiData.testDeleted'));
      }
      if (runResult?.case_id === item.id) setRunResult(null);
      await refreshItems();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function runTest(item) {
    setRunningCaseId(item.id);
    setRunResult(null);
    setError('');
    try {
      setRunResult(await runAITestCaseApi(accessToken, item.id));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRunningCaseId(null);
    }
  }

  function setTab(tab) {
    setActiveTab(tab);
    setLoading(
      tab !== 'voices'
        && tab !== 'instructions'
        && tab !== 'csvImport'
        && tab !== 'prohibitedTerms',
    );
    setInstructionsLoading(tab === 'instructions');
    setTermsLoading(tab === 'prohibitedTerms');
    setNotice('');
    setError('');
    setRunResult(null);
    setFormOpen(false);
  }

  async function saveTrainingExample(event) {
    event.preventDefault();
    setSavingTrainingExample(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        ...trainingExampleForm,
        sort_order: Number(trainingExampleForm.sort_order) || 0,
      };
      if (editingTrainingExampleId) {
        await updateAITrainingExampleApi(accessToken, editingTrainingExampleId, payload);
      } else {
        await createAITrainingExampleApi(accessToken, payload);
      }
      setTrainingExampleForm({
        question: '', answer_zh: '', answer_pinyin: '', answer_vi: '', enabled: true, sort_order: 0,
      });
      setEditingTrainingExampleId(null);
      setTrainingExamples(await listAITrainingExamplesApi(accessToken).then((r) => r.items));
      setNotice(t('dashboard.admin.aiData.trainingExamples.saved'));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingTrainingExample(false);
    }
  }

  function editTrainingExample(example) {
    setEditingTrainingExampleId(example.id);
    setTrainingExampleForm({
      question: example.question,
      answer_zh: example.answer_zh,
      answer_pinyin: example.answer_pinyin,
      answer_vi: example.answer_vi,
      enabled: Boolean(example.enabled),
      sort_order: example.sort_order || 0,
    });
    setError('');
  }

  async function deleteTrainingExample(example) {
    if (!window.confirm(t('dashboard.admin.aiData.trainingExamples.confirmDelete'))) return;
    setError('');
    try {
      await deleteAITrainingExampleApi(accessToken, example.id);
      setTrainingExamples((previous) => previous.filter((item) => item.id !== example.id));
      if (editingTrainingExampleId === example.id) {
        setEditingTrainingExampleId(null);
        setTrainingExampleForm({
          question: '', answer_zh: '', answer_pinyin: '', answer_vi: '', enabled: true, sort_order: 0,
        });
      }
      setNotice(t('dashboard.admin.aiData.trainingExamples.deleted'));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function saveRuntimeInstructions(event) {
    event.preventDefault();
    setInstructionsSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await updateAIRuntimeInstructionsApi(
        accessToken,
        runtimeInstructions,
      );
      setRuntimeInstructions(result.content);
      setNotice(t('dashboard.admin.aiData.instructions.saved'));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setInstructionsSaving(false);
    }
  }

  async function saveProhibitedTerms(event) {
    event.preventDefault();
    setTermsSaving(true);
    setError('');
    setNotice('');
    try {
      const terms = prohibitedTerms
        .split(/\r?\n/)
        .map((term) => term.trim())
        .filter(Boolean);
      const result = await updateAIProhibitedTermsApi(accessToken, terms);
      setProhibitedTerms(result.terms.join('\n'));
      setNotice(t('dashboard.admin.aiData.moderation.saved'));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setTermsSaving(false);
    }
  }

  const splitStats = ['train', 'validation', 'test'].map((split) => ({
    split,
    label: t(`dashboard.admin.aiData.splits.${split}`),
    documents: documents.filter((item) => item.dataset_split === split).length,
    testCases: testCases.filter((item) => item.dataset_split === split).length,
  }));
  const chartRows = splitStats.flatMap((split) => [
    {
      key: `${split.split}-documents`,
      label: `${split.label} · ${t('dashboard.admin.aiData.documentsTab')}`,
      value: split.documents,
      color: 'var(--admin-chart-blue)',
    },
    {
      key: `${split.split}-tests`,
      label: `${split.label} · ${t('dashboard.admin.aiData.testsTab')}`,
      value: split.testCases,
      color: 'var(--admin-chart-violet)',
    },
  ]);
  const maxChartValue = Math.max(0, ...chartRows.map((row) => row.value));
  const chartTotal = chartRows.reduce((total, row) => total + row.value, 0);
  const chartAnimationKey = chartRows.map((row) => row.value).join(':');

  useEffect(() => {
    const chartRoot = chartMotionRef.current;
    if (!chartRoot || !isOverviewTab || loading || chartTotal === 0) {
      return undefined;
    }

    chartRoot.classList.remove('is-ready');
    let readyFrame;
    const firstFrame = requestAnimationFrame(() => {
      readyFrame = requestAnimationFrame(() => {
        chartRoot.classList.add('is-ready');
      });
    });

    return () => {
      cancelAnimationFrame(firstFrame);
      if (readyFrame) cancelAnimationFrame(readyFrame);
      chartRoot.classList.remove('is-ready');
    };
  }, [chartAnimationKey, chartTotal, isOverviewTab, loading]);

  async function handleCsvImport(event) {
    event.preventDefault();
    if (!csvFile) return;
    setCsvImporting(true);
    setError('');
    setNotice('');
    setCsvResult(null);
    try {
      const result = await importDatasetCsvApi(accessToken, {
        file: csvFile,
        source: csvSource,
        license: csvLicense,
        split: csvSplit,
      });
      setCsvResult(result);
      setNotice(t('dashboard.admin.aiData.csvImport.saved'));
      setCsvFile(null);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCsvImporting(false);
    }
  }

  function renderTabs() {
    const tabs = [
      { key: 'overview', label: t('dashboard.admin.aiData.overviewTab') },
      { key: 'documents', label: t('dashboard.admin.aiData.documentsTab') },
      { key: 'tests', label: t('dashboard.admin.aiData.testsTab') },
      { key: 'voices', label: t('dashboard.admin.aiData.tts.tab') },
      { key: 'csvImport', label: t('dashboard.admin.aiData.csvImport.tab') },
      {
        key: 'instructions',
        label: t('dashboard.admin.aiData.instructions.tab'),
      },
      {
        key: 'prohibitedTerms',
        label: t('dashboard.admin.aiData.moderation.tab'),
      },
    ];

    return (
      <div className="ai-data-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            type="button"
            role="tab"
            key={tab.key}
            aria-selected={activeTab === tab.key}
            className={activeTab === tab.key ? 'active' : ''}
            onClick={() => setTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>
    );
  }

  const formatDate = (value) => new Intl.DateTimeFormat(
    i18n.language,
    { dateStyle: 'medium' },
  ).format(new Date(value));

  if (isCsvImportTab) {
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact">
          <div>
            <span className="admin-eyebrow">
              {t('dashboard.admin.aiData.eyebrow')}
            </span>
            <h1>{t('dashboard.admin.aiData.title')}</h1>
            <p>{t('dashboard.admin.aiData.description')}</p>
          </div>
        </div>
        <div className="ai-data-standalone-tabs">{renderTabs()}</div>
        {notice && <p className="ai-data-success" role="status">{notice}</p>}
        {error && !isSessionExpiredError && <p className="admin-error" role="alert">{error}</p>}
        <form className="admin-panel ai-data-distribution" onSubmit={handleCsvImport}>
          <div className="ai-data-form-grid">
            <Field label={t('dashboard.admin.aiData.csvImport.file')} wide>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => setCsvFile(event.target.files?.[0] || null)}
              />
            </Field>
            <Field label={t('dashboard.admin.aiData.csvImport.source')}>
              <input
                value={csvSource}
                maxLength={255}
                onChange={(event) => setCsvSource(event.target.value)}
              />
            </Field>
            <Field label={t('dashboard.admin.aiData.csvImport.license')}>
              <input
                value={csvLicense}
                maxLength={255}
                onChange={(event) => setCsvLicense(event.target.value)}
              />
            </Field>
            <Field label={t('dashboard.admin.aiData.csvImport.split')}>
              <SplitSelect
                value={csvSplit}
                onChange={(event) => setCsvSplit(event.target.value)}
                t={t}
              />
            </Field>
          </div>
          <p className="ai-data-rubric-help">
            {t('dashboard.admin.aiData.csvImport.hint')}
          </p>
          <button
            type="submit"
            className="ai-data-primary-button"
            disabled={!csvFile || csvImporting}
            aria-busy={csvImporting}
          >
            <Upload size={15} aria-hidden="true" />
            {csvImporting
              ? t('dashboard.admin.aiData.csvImport.importing')
              : t('dashboard.admin.aiData.csvImport.submit')}
          </button>
        </form>
        {csvResult && (
          <section className="ai-data-run-result" aria-live="polite">
            <div className="ai-data-run-heading">
              <div>
                <strong>{t('dashboard.admin.aiData.csvImport.resultTitle')}</strong>
                <span>{csvResult.output_file}</span>
              </div>
            </div>
            <div className="ai-data-answer-grid">
              <div>
                <strong>{t('dashboard.admin.aiData.csvImport.importedRows')}</strong>
                <p>{csvResult.imported_rows}</p>
              </div>
              <div>
                <strong>{t('dashboard.admin.aiData.csvImport.outputRecords')}</strong>
                <p>
                  {csvResult.output_records}
                  {' · train '}{csvResult.by_split?.train ?? '—'}
                  {' · validation '}{csvResult.by_split?.validation ?? '—'}
                  {' · test '}{csvResult.by_split?.test ?? '—'}
                </p>
              </div>
            </div>
            {csvResult.errors?.length > 0 && (
              <div className="ai-data-sources">
                <strong>{t('dashboard.admin.aiData.csvImport.errorsTitle')}</strong>
                {csvResult.errors.map((message) => (
                  <span key={message}>{message}</span>
                ))}
              </div>
            )}
          </section>
        )}
      </section>
    );
  }

  if (isVoiceTab) {
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact">
          <div>
            <span className="admin-eyebrow">
              {t('dashboard.admin.aiData.eyebrow')}
            </span>
            <h1>{t('dashboard.admin.aiData.title')}</h1>
            <p>{t('dashboard.admin.aiData.description')}</p>
          </div>
        </div>
        <div className="ai-data-standalone-tabs">{renderTabs()}</div>
        <TTSVoiceManagement accessToken={accessToken} />
      </section>
    );
  }

  if (isInstructionsTab) {
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact">
          <div>
            <span className="admin-eyebrow">
              {t('dashboard.admin.aiData.eyebrow')}
            </span>
            <h1>{t('dashboard.admin.aiData.title')}</h1>
            <p>{t('dashboard.admin.aiData.description')}</p>
          </div>
        </div>
        <div className="ai-data-standalone-tabs">{renderTabs()}</div>
        <div className="ai-data-notice" role="note">
          <Database size={19} aria-hidden="true" />
          <p>
            {t('dashboard.admin.aiData.instructions.priority')}
            {' '}
            <strong>
              {t('dashboard.admin.aiData.instructions.priorityPolicy')}
            </strong>
          </p>
        </div>
        {notice && <p className="ai-data-success" role="status">{notice}</p>}
        {error && !isSessionExpiredError && <p className="admin-error" role="alert">{error}</p>}
        <form onSubmit={saveRuntimeInstructions}>
          <div className="ai-data-form-grid">
            <Field
              label={t('dashboard.admin.aiData.instructions.label')}
              wide
            >
              <textarea
                rows="12"
                maxLength="10000"
                value={runtimeInstructions}
                onChange={(event) => setRuntimeInstructions(event.target.value)}
                placeholder={t(
                  'dashboard.admin.aiData.instructions.placeholder',
                )}
                disabled={instructionsLoading || instructionsSaving}
              />
            </Field>
          </div>
          <div className="ai-data-form-footer">
            <button
              type="submit"
              className="ai-data-primary-button"
              disabled={instructionsLoading || instructionsSaving}
            >
              {instructionsSaving
                ? t('dashboard.admin.aiData.instructions.saving')
                : t('dashboard.admin.aiData.instructions.save')}
            </button>
          </div>
        </form>

        <section className="admin-panel ai-data-distribution" aria-labelledby="ai-training-examples-title">
          <div className="admin-panel-heading">
            <div>
              <h2 id="ai-training-examples-title">
                {t('dashboard.admin.aiData.trainingExamples.title')}
              </h2>
              <p>{t('dashboard.admin.aiData.trainingExamples.description')}</p>
            </div>
          </div>

          <form onSubmit={saveTrainingExample}>
            <div className="ai-data-form-grid">
              <Field label={t('dashboard.admin.aiData.trainingExamples.question')} wide>
                <input
                  value={trainingExampleForm.question}
                  maxLength={500}
                  required
                  onChange={(event) => setTrainingExampleForm((prev) => ({ ...prev, question: event.target.value }))}
                />
              </Field>
              <Field label={t('dashboard.admin.aiData.trainingExamples.answerZh')} wide>
                <input
                  value={trainingExampleForm.answer_zh}
                  maxLength={500}
                  required
                  onChange={(event) => setTrainingExampleForm((prev) => ({ ...prev, answer_zh: event.target.value }))}
                />
              </Field>
              <Field label={t('dashboard.admin.aiData.trainingExamples.answerPinyin')} wide>
                <input
                  value={trainingExampleForm.answer_pinyin}
                  maxLength={500}
                  required
                  onChange={(event) => setTrainingExampleForm((prev) => ({ ...prev, answer_pinyin: event.target.value }))}
                />
              </Field>
              <Field label={t('dashboard.admin.aiData.trainingExamples.answerVi')} wide>
                <input
                  value={trainingExampleForm.answer_vi}
                  maxLength={1000}
                  required
                  onChange={(event) => setTrainingExampleForm((prev) => ({ ...prev, answer_vi: event.target.value }))}
                />
              </Field>
              <Field label={t('dashboard.admin.aiData.trainingExamples.sortOrder')}>
                <input
                  type="number"
                  min="0"
                  value={trainingExampleForm.sort_order}
                  onChange={(event) => setTrainingExampleForm((prev) => ({ ...prev, sort_order: event.target.value }))}
                />
              </Field>
              <label className="ai-settings-field">
                <span>{t('dashboard.admin.aiData.trainingExamples.enabled')}</span>
                <input
                  type="checkbox"
                  checked={Boolean(trainingExampleForm.enabled)}
                  onChange={(event) => setTrainingExampleForm((prev) => ({ ...prev, enabled: event.target.checked }))}
                />
              </label>
            </div>
            <div className="ai-data-form-footer">
              <button
                type="submit"
                className="ai-data-primary-button"
                disabled={savingTrainingExample}
                aria-busy={savingTrainingExample}
              >
                {savingTrainingExample
                  ? t('dashboard.admin.aiData.trainingExamples.saving')
                  : (editingTrainingExampleId
                    ? t('dashboard.admin.aiData.trainingExamples.saveEdit')
                    : t('dashboard.admin.aiData.trainingExamples.add'))}
              </button>
              {editingTrainingExampleId && (
                <button
                  type="button"
                  className="ai-data-secondary-button"
                  onClick={() => {
                    setEditingTrainingExampleId(null);
                    setTrainingExampleForm({
                      question: '', answer_zh: '', answer_pinyin: '', answer_vi: '', enabled: true, sort_order: 0,
                    });
                  }}
                >
                  {t('dashboard.admin.aiData.trainingExamples.cancelEdit')}
                </button>
              )}
            </div>
          </form>

          {trainingExamplesLoading ? (
            <p className="ai-data-rubric-help">{t('dashboard.admin.loadingData')}</p>
          ) : trainingExamples.length ? (
            <div className="ai-data-table-card">
              {trainingExamples.map((example) => (
                <div key={example.id} className="admin-mini-row">
                  <div>
                    <strong>{example.question}</strong>
                    <small>{example.answer_zh} · {example.answer_pinyin}</small>
                    <small>{example.answer_vi}</small>
                  </div>
                  <span className="mini-status">
                    {example.enabled
                      ? t('dashboard.admin.aiData.trainingExamples.enabledLabel')
                      : t('dashboard.admin.aiData.trainingExamples.disabledLabel')}
                  </span>
                  <button type="button" className="table-action" onClick={() => editTrainingExample(example)}>
                    {t('dashboard.admin.aiData.trainingExamples.edit')}
                  </button>
                  <button type="button" className="table-action" onClick={() => void deleteTrainingExample(example)}>
                    {t('dashboard.admin.aiData.trainingExamples.delete')}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="ai-data-rubric-help">{t('dashboard.admin.aiData.trainingExamples.empty')}</p>
          )}
        </section>
      </section>
    );
  }

  if (isProhibitedTermsTab) {
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact">
          <div>
            <span className="admin-eyebrow">
              {t('dashboard.admin.aiData.eyebrow')}
            </span>
            <h1>{t('dashboard.admin.aiData.title')}</h1>
            <p>{t('dashboard.admin.aiData.description')}</p>
          </div>
        </div>
        <div className="ai-data-standalone-tabs">{renderTabs()}</div>
        <div className="ai-data-notice" role="note">
          <Database size={19} aria-hidden="true" />
          <p>{t('dashboard.admin.aiData.moderation.policy')}</p>
        </div>
        {notice && <p className="ai-data-success" role="status">{notice}</p>}
        {error && !isSessionExpiredError && <p className="admin-error" role="alert">{error}</p>}
        <form onSubmit={saveProhibitedTerms}>
          <div className="ai-data-form-grid">
            <Field label={t('dashboard.admin.aiData.moderation.label')} wide>
              <textarea
                rows="14"
                maxLength="64500"
                value={prohibitedTerms}
                onChange={(event) => setProhibitedTerms(event.target.value)}
                placeholder={t('dashboard.admin.aiData.moderation.placeholder')}
                disabled={termsLoading || termsSaving}
              />
            </Field>
          </div>
          <div className="ai-data-form-footer">
            <button
              type="submit"
              className="ai-data-primary-button"
              disabled={termsLoading || termsSaving}
            >
              {termsSaving
                ? t('dashboard.admin.aiData.moderation.saving')
                : t('dashboard.admin.aiData.moderation.save')}
            </button>
          </div>
        </form>
      </section>
    );
  }

  if (isOverviewTab) {
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact">
          <div>
            <span className="admin-eyebrow">
              {t('dashboard.admin.aiData.eyebrow')}
            </span>
            <h1>{t('dashboard.admin.aiData.title')}</h1>
            <p>{t('dashboard.admin.aiData.description')}</p>
          </div>
          <button
            type="button"
            className="admin-refresh"
            onClick={refreshItems}
            disabled={loading}
            aria-busy={loading}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {t('dashboard.admin.refresh')}
          </button>
        </div>

        <div className="ai-data-toolbar ai-data-overview-toolbar">
          {renderTabs()}
        </div>
        <div className="ai-data-notice" role="note">
          <Database size={19} aria-hidden="true" />
          <p>{t('dashboard.admin.aiData.currentModelNotice')}</p>
        </div>
        {error && !isSessionExpiredError && <p className="admin-error" role="alert">{error}</p>}

        <div
          ref={chartMotionRef}
          className="admin-chart-grid chart-motion admin-overview ai-data-chart-grid"
          aria-busy={loading}
        >
          <section className="admin-panel admin-chart-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>{t('dashboard.admin.aiData.dataDistributionTitle')}</h2>
                <p>{t('dashboard.admin.aiData.dataDistributionDescription')}</p>
              </div>
            </div>
            {loading && chartTotal === 0 ? (
              <DataLoader className="admin-chart-empty" label={t('dashboard.admin.loadingData')} />
            ) : error && chartTotal === 0 ? (
              <div className="admin-chart-empty admin-chart-error" role="alert">
                <span>{t('dashboard.admin.aiData.loadFailed')}</span>
                <button type="button" onClick={refreshItems}>
                  {t('dashboard.admin.tryAgain')}
                </button>
              </div>
            ) : chartTotal === 0 ? (
              <p className="admin-chart-empty">
                {t('dashboard.admin.aiData.dataDistributionEmpty')}
              </p>
            ) : (
              <div className="admin-status-charts ai-data-distribution">
                <div className="admin-chart-breakdown">
                  {chartRows.map((row, index) => {
                    const percent = maxChartValue
                      ? Math.round((row.value / maxChartValue) * 100)
                      : 0;
                    return (
                      <div className="admin-chart-row" key={row.key}>
                        <div className="admin-chart-row-label">
                          <span
                            className="admin-chart-dot"
                            style={{ '--chart-color': row.color }}
                          />
                          <span>{row.label}</span>
                          <strong>{row.value}</strong>
                        </div>
                        <div
                          className="admin-chart-track"
                          role="img"
                          aria-label={`${row.label}: ${row.value} (${percent}%)`}
                        >
                          <span
                            className="admin-chart-fill"
                            style={{
                              '--bar-width': `${percent}%`,
                              '--chart-color': row.color,
                              '--chart-order': index,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="admin-chart-note">
                  {t('dashboard.admin.aiData.dataDistributionNote', {
                    total: chartTotal,
                  })}
                </p>
              </div>
            )}
          </section>

          <section className="admin-panel admin-chart-panel ai-model-evaluation">
            <div className="admin-panel-heading">
              <div>
                <h2>{t('dashboard.admin.aiData.modelEvaluationTitle')}</h2>
                <p>{t('dashboard.admin.aiData.modelEvaluationDescription')}</p>
              </div>
            </div>
            {researchStatus?.dataset_available || researchStatus?.model_a_available || researchStatus?.model_b_available ? (
              <div className="ai-research-status">
                {researchStatus.dataset_available && (
                  <div className="ai-research-card">
                    <strong>{t('dashboard.admin.aiData.researchDataset')}</strong>
                    <span>
                      {researchStatus.dataset.dataset_version}
                      {' · '}
                      {t('dashboard.admin.aiData.researchTotal')}:{' '}
                      {researchStatus.dataset.total_records}
                    </span>
                    <span>
                      {t('dashboard.admin.aiData.researchTrain')}:{' '}
                      {researchStatus.dataset.by_split?.train ?? '—'}
                      {' · '}
                      {t('dashboard.admin.aiData.researchValidation')}:{' '}
                      {researchStatus.dataset.by_split?.validation ?? '—'}
                      {' · '}
                      {t('dashboard.admin.aiData.researchTest')}:{' '}
                      {researchStatus.dataset.by_split?.test ?? '—'}
                    </span>
                    {researchStatus.dataset.content_sha256 && (
                      <span className="ai-research-hash">
                        sha256 {String(researchStatus.dataset.content_sha256).slice(0, 12)}…
                      </span>
                    )}
                  </div>
                )}
                {researchStatus.model_a_available && (
                  <div className="ai-research-card">
                    <strong>{t('dashboard.admin.aiData.researchModelA')}</strong>
                    <span>
                      {researchStatus.model_a.status}
                      {' · '}
                      {researchStatus.model_a.device}
                      {' · '}
                      {t('dashboard.admin.aiData.researchEpochs')}:{' '}
                      {researchStatus.model_a.epochs_completed}
                    </span>
                    <span>
                      {t('dashboard.admin.aiData.researchParameters')}:{' '}
                      {researchStatus.model_a.parameters}
                    </span>
                    <span>
                      {t('dashboard.admin.aiData.researchValPerplexity')}:{' '}
                      {formatResearchMetric(researchStatus.model_a.final_val_perplexity)}
                      {' · '}
                      {t('dashboard.admin.aiData.researchTrainPerplexity')}:{' '}
                      {formatResearchMetric(researchStatus.model_a.final_train_perplexity)}
                    </span>
                    <span className="ai-research-note">
                      {t('dashboard.admin.aiData.researchPerplexityNote')}
                    </span>
                  </div>
                )}
                {researchStatus.model_b_available && (
                  <div className="ai-research-card">
                    <strong>{t('dashboard.admin.aiData.researchModelB')}</strong>
                    <span>
                      {researchStatus.model_b.base_model}
                      {' · '}
                      {researchStatus.model_b.status}
                      {' · '}
                      {t('dashboard.admin.aiData.researchEpochs')}:{' '}
                      {researchStatus.model_b.epochs}
                    </span>
                    <span>
                      {t('dashboard.admin.aiData.researchTrain')}:{' '}
                      {researchStatus.model_b.train_records}
                      {' · '}
                      {t('dashboard.admin.aiData.researchTrainLoss')}:{' '}
                      {formatResearchMetric(researchStatus.model_b.avg_train_loss, 3)}
                    </span>
                    <span>
                      {t('dashboard.admin.aiData.researchTestFormatRate')}:{' '}
                      {Number.isFinite(Number(researchStatus.model_b.test_format_rate))
                        ? `${Math.round(Number(researchStatus.model_b.test_format_rate) * 100)}%`
                        : '—'}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="ai-model-evaluation-placeholder" role="note">
                <strong>{t('dashboard.admin.aiData.modelEvaluationPending')}</strong>
                <p>{t('dashboard.admin.aiData.researchNotAvailable')}</p>
              </div>
            )}
          </section>
        </div>
      </section>
    );
  }

  return (
    <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
      <div className="admin-page-heading compact">
        <div>
          <span className="admin-eyebrow">
            {t('dashboard.admin.aiData.eyebrow')}
          </span>
          <h1>{t('dashboard.admin.aiData.title')}</h1>
          <p>{t('dashboard.admin.aiData.description')}</p>
        </div>
        <button
          type="button"
          className="admin-refresh"
          onClick={refreshItems}
          disabled={loading}
          aria-busy={loading}
        >
          <RefreshCw size={15} aria-hidden="true" />
          {t('dashboard.admin.refresh')}
        </button>
      </div>

      <div className="ai-data-notice" role="note">
        <Database size={19} aria-hidden="true" />
        <p>{t('dashboard.admin.aiData.currentModelNotice')}</p>
      </div>

      <div className="ai-data-toolbar">
        {renderTabs()}
        <button
          type="button"
          className="ai-data-primary-button"
          onClick={openCreateForm}
        >
          <FilePlus2 size={17} aria-hidden="true" />
          {isDocumentTab
            ? t('dashboard.admin.aiData.addDocument')
            : t('dashboard.admin.aiData.addTest')}
        </button>
      </div>

      {notice && <p className="ai-data-success" role="status">{notice}</p>}
      {error && !isSessionExpiredError && <p className="admin-error" role="alert">{error}</p>}

      {runResult && (
        <section className="ai-data-run-result" aria-live="polite">
          <div className="ai-data-run-heading">
            <div>
              <strong>{t('dashboard.admin.aiData.runResult')}</strong>
              <span>{runResult.model} · {runResult.elapsed_ms} ms</span>
            </div>
            <button
              type="button"
              onClick={() => setRunResult(null)}
              aria-label={t('dashboard.admin.aiData.closeResult')}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="ai-data-answer-grid">
            <div>
              <strong>{t('dashboard.admin.aiData.expectedAnswer')}</strong>
              <p>{runResult.expected_answer || t('dashboard.admin.aiData.noExpectedAnswer')}</p>
            </div>
            <div>
              <strong>{t('dashboard.admin.aiData.actualAnswer')}</strong>
              <p>{runResult.actual_answer}</p>
            </div>
          </div>
          <p className="ai-data-rubric-help">
            {t('dashboard.admin.aiData.rubricReminder')}
          </p>
          {runResult.citations.length > 0 && (
            <div className="ai-data-sources">
              <strong>{t('dashboard.admin.aiData.sources')}</strong>
              {runResult.citations.map((citation) => (
                <span key={`${citation.document_id}-${citation.chunk_no}`}>
                  {citation.source_name}
                  {citation.topic ? ` · ${citation.topic}` : ''}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="admin-table-card ai-data-table-card">
        {loading && items.length === 0 ? (
          <DataLoader label={t('dashboard.admin.loadingData')} />
        ) : error && items.length === 0 ? (
          <div className="empty-state is-error">
            <span className="empty-state-icon" aria-hidden="true">!</span>
            <strong>{t('dashboard.admin.aiData.loadFailed')}</strong>
            <button type="button" className="table-action" onClick={refreshItems}>
              {t('dashboard.admin.tryAgain')}
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon" aria-hidden="true">
              <Database size={20} />
            </span>
            <strong>
              {isDocumentTab
                ? t('dashboard.admin.aiData.noDocuments')
                : t('dashboard.admin.aiData.noTests')}
            </strong>
          </div>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-users-table ai-data-table">
              <thead>
                <tr>
                  <th>{isDocumentTab
                    ? t('dashboard.admin.aiData.documentName')
                    : t('dashboard.admin.aiData.testName')}</th>
                  <th>{isDocumentTab
                    ? t('dashboard.admin.aiData.topic')
                    : t('dashboard.admin.aiData.category')}</th>
                  <th>{t('dashboard.admin.aiData.split')}</th>
                  <th>{isDocumentTab
                    ? t('dashboard.admin.aiData.status')
                    : t('dashboard.admin.aiData.enabled')}</th>
                  <th>{isDocumentTab
                    ? t('dashboard.admin.aiData.chunks')
                    : t('dashboard.admin.aiData.source')}</th>
                  <th>{t('dashboard.admin.tableActions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{isDocumentTab ? item.source_name : item.name}</strong>
                      <small className="ai-data-subtext">
                        {isDocumentTab
                          ? `${t('dashboard.admin.aiData.version')} ${item.version} · ${formatDate(item.created_at)}`
                          : item.source_name}
                      </small>
                    </td>
                    <td>
                      {isDocumentTab
                        ? item.topic || '—'
                        : t(`dashboard.admin.aiData.categories.${item.category}`)}
                    </td>
                    <td>
                      <span className={`ai-data-pill split-${item.dataset_split}`}>
                        {t(`dashboard.admin.aiData.splits.${item.dataset_split}`)}
                      </span>
                    </td>
                    <td>
                      {isDocumentTab
                        ? t(`dashboard.admin.aiData.statuses.${item.status}`)
                        : item.enabled
                          ? t('dashboard.admin.aiData.enabledYes')
                          : t('dashboard.admin.aiData.enabledNo')}
                    </td>
                    <td>
                      {isDocumentTab
                        ? item.chunk_count
                        : item.source_uri || item.license}
                    </td>
                    <td>
                      <div className="ai-data-row-actions">
                        {!isDocumentTab && (
                          <button
                            type="button"
                            onClick={() => runTest(item)}
                            disabled={
                              runningCaseId === item.id
                              || !item.enabled
                              || item.dataset_split !== 'test'
                            }
                            title={t('dashboard.admin.aiData.runOnlyTestSplit')}
                          >
                            <Play size={15} aria-hidden="true" />
                            {runningCaseId === item.id
                              ? t('dashboard.admin.aiData.running')
                              : t('dashboard.admin.aiData.run')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          aria-label={t('dashboard.admin.aiData.edit')}
                        >
                          <Pencil size={15} aria-hidden="true" />
                          {t('dashboard.admin.aiData.edit')}
                        </button>
                        <button
                          type="button"
                          className="is-danger"
                          onClick={() => handleDelete(item)}
                          aria-label={t('dashboard.admin.delete')}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          {t('dashboard.admin.delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formOpen && (
        <div className="ai-data-modal-backdrop">
          <section
            className="ai-data-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-data-form-title"
          >
            <div className="ai-data-modal-header">
              <div>
                <span className="admin-eyebrow">
                  {isDocumentTab
                    ? t('dashboard.admin.aiData.documentsTab')
                    : t('dashboard.admin.aiData.testsTab')}
                </span>
                <h2 id="ai-data-form-title">
                  {editingId
                    ? t('dashboard.admin.aiData.edit')
                    : isDocumentTab
                      ? t('dashboard.admin.aiData.addDocument')
                      : t('dashboard.admin.aiData.addTest')}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeForm}
                aria-label={t('dashboard.admin.aiData.closeForm')}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="ai-data-form-grid">
                {isDocumentTab ? (
                  <>
                    <Field label={t('dashboard.admin.aiData.documentName')}>
                      <input name="source_name" maxLength="255" required value={form.source_name} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.topic')}>
                      <input name="topic" maxLength="128" value={form.topic} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.source')}>
                      <input name="source_uri" maxLength="1024" value={form.source_uri} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.license')}>
                      <input name="license" maxLength="255" required value={form.license} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.language')}>
                      <select name="language" value={form.language} onChange={updateField}>
                        <option value="zh">中文 (zh)</option>
                        <option value="vi">Tiếng Việt (vi)</option>
                        <option value="zh-vi">中文 - Tiếng Việt</option>
                      </select>
                    </Field>
                    <Field label={t('dashboard.admin.aiData.split')}>
                      <SplitSelect value={form.dataset_split} onChange={updateField} t={t} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.status')}>
                      <select name="status" value={form.status} onChange={updateField}>
                        <option value="draft">{t('dashboard.admin.aiData.statuses.draft')}</option>
                        <option value="active">{t('dashboard.admin.aiData.statuses.active')}</option>
                      </select>
                    </Field>
                    <Field label={t('dashboard.admin.aiData.content')} wide>
                      <textarea
                        name="content"
                        rows="12"
                        maxLength="200000"
                        required
                        value={form.content}
                        onChange={updateField}
                        placeholder={t('dashboard.admin.aiData.contentPlaceholder')}
                      />
                    </Field>
                  </>
                ) : (
                  <>
                    <Field label={t('dashboard.admin.aiData.testName')}>
                      <input name="name" maxLength="255" required value={form.name} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.category')}>
                      <select name="category" value={form.category} onChange={updateField}>
                        {TEST_CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {t(`dashboard.admin.aiData.categories.${category}`)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t('dashboard.admin.aiData.split')}>
                      <SplitSelect value={form.dataset_split} onChange={updateField} t={t} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.sourceName')}>
                      <input name="source_name" maxLength="255" required value={form.source_name} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.source')}>
                      <input name="source_uri" maxLength="1024" value={form.source_uri} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.license')}>
                      <input name="license" maxLength="255" required value={form.license} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.input')} wide>
                      <textarea name="input_text" rows="4" maxLength="12000" required value={form.input_text} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.expectedAnswer')} wide>
                      <textarea name="expected_answer" rows="4" maxLength="20000" value={form.expected_answer} onChange={updateField} />
                    </Field>
                    <Field label={t('dashboard.admin.aiData.rubric')} wide>
                      <textarea name="rubric" rows="4" maxLength="5000" required value={form.rubric} onChange={updateField} />
                    </Field>
                    <label className="ai-data-checkbox ai-data-field--wide">
                      <input name="enabled" type="checkbox" checked={form.enabled} onChange={updateField} />
                      <span>{t('dashboard.admin.aiData.enabled')}</span>
                    </label>
                  </>
                )}
              </div>

              {error && !isSessionExpiredError && <p className="admin-error" role="alert">{error}</p>}
              <div className="ai-data-form-footer">
                <button type="button" className="ai-data-secondary-button" onClick={closeForm} disabled={saving}>
                  {t('dashboard.admin.aiData.cancel')}
                </button>
                <button type="submit" className="ai-data-primary-button" disabled={saving}>
                  {saving
                    ? t('dashboard.admin.aiData.saving')
                    : t('dashboard.admin.aiData.save')}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

function SessionExpiredNotice({ open }) {
  const [leaving, setLeaving] = useState(false);

  if (!open) return null;

  const handleConfirm = () => {
    setLeaving(true);
    window.setTimeout(() => {
      window.location.assign('/login');
    }, 350);
  };

  return (
    <div className={`session-expired-overlay${leaving ? ' is-leaving' : ''}`}>
      <div
        className="session-expired-panel"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="session-expired-title"
        aria-describedby="session-expired-desc"
      >
        <h2 id="session-expired-title">Phiên quản trị đã hết hạn</h2>
        <p id="session-expired-desc">
          Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại để tiếp tục.
        </p>
        <button
          type="button"
          className="ai-data-primary-button"
          onClick={handleConfirm}
          autoFocus
        >
          OK
        </button>
      </div>
    </div>
  );
}

function Field({ label, wide = false, children }) {
  return (
    <label className={`ai-data-field ${wide ? 'ai-data-field--wide' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function SplitSelect({ value, onChange, t }) {
  return (
    <select name="dataset_split" value={value} onChange={onChange}>
      {['train', 'validation', 'test'].map((split) => (
        <option key={split} value={split}>
          {t(`dashboard.admin.aiData.splits.${split}`)}
        </option>
      ))}
    </select>
  );
}
