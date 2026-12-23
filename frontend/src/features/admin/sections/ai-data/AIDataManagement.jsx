import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Database,
  Download,
  FilePlus2,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import RefreshButton from '../../../../components/common/RefreshButton';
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
  createDatasetRecordApi,
  deleteAITrainingExampleApi,
  deleteDatasetRecordApi,
  downloadDatasetCsvTemplateApi,
  getDatasetQuotaApi,
  getEvaluationResultsApi,
  getResearchStatusApi,
  putEvaluationScoreApi,
  importDatasetCsvApi,
  importDatasetDocumentsApi,
  listAITrainingExamplesApi,
  listAIDocumentsApi,
  listDatasetCsvTemplatesApi,
  listDatasetRecordsApi,
  listDatasetVersionsApi,
  listAITestCasesApi,
  runAITestCaseApi,
  updateAIDocumentApi,
  updateDatasetRecordApi,
  updateAITrainingExampleApi,
  updateAIProhibitedTermsApi,
  updateAIRuntimeInstructionsApi,
  updateAITestCaseApi,
} from '../../aiDocuments.api';
import TTSVoiceManagement from './TTSVoiceManagement';
import SentencePatternManager from '../../../sentence-patterns/SentencePatternManager';
import DatasetPairplot from './DatasetPairplot';
import DatasetQuotaBoard from './DatasetQuotaBoard';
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

const HUMAN_SCORE_FIELDS = [
  'grammar_correctness',
  'semantic_correctness',
  'context_fit',
  'naturalness',
  'usefulness',
  'grounding',
];

const DATASET_TOPICS = ['airport', 'hotel', 'restaurant', 'shopping', 'directions', 'transport', 'general_travel'];
const DATASET_CATEGORIES = [
  'qa', 'vocabulary', 'grammar', 'correction', 'dialogue', 'generation', 'missing_evidence', 'out_of_scope',
];
const ERROR_TYPES = [
  'none', 'measure_word', 'word_order', 'wrong_word', 'missing_word', 'extra_word',
  'particle', 'wrong_character', 'grammar_pattern', 'other',
];
const PARTS_OF_SPEECH = [
  'noun', 'verb', 'adjective', 'adverb', 'measure_word', 'pronoun',
  'preposition', 'conjunction', 'particle', 'number', 'phrase', 'other',
];
// Trường riêng theo nhóm của bộ dữ liệu v4 (gửi kèm khi lưu mẫu).
const V4_CATEGORY_FIELDS = {
  vocabulary: ['term_zh', 'term_pinyin', 'term_vi', 'part_of_speech'],
  grammar: ['pattern', 'explanation_vi'],
  correction: ['wrong_zh', 'is_correct', 'error_type', 'explanation_vi'],
};
const EMPTY_DATASET_FORM = {
  user_text: '',
  assistant_zh: '',
  assistant_pinyin: '',
  assistant_vi: '',
  category: 'qa',
  topic: 'airport',
  split: 'train',
  usage: 'trainable',
  term_zh: '',
  term_pinyin: '',
  term_vi: '',
  part_of_speech: '',
  pattern: '',
  explanation_vi: '',
  wrong_zh: '',
  is_correct: false,
  error_type: 'other',
};

function datasetPayload(form, version) {
  const payload = {
    user_text: form.user_text,
    assistant_zh: form.assistant_zh,
    assistant_pinyin: form.assistant_pinyin,
    assistant_vi: form.assistant_vi,
    category: form.category,
    topic: form.topic,
    split: form.split,
  };
  if (version !== 'v4') return payload;
  payload.usage = form.usage;
  (V4_CATEGORY_FIELDS[form.category] || []).forEach((field) => {
    payload[field] = field === 'is_correct' ? Boolean(form.is_correct) : form[field];
  });
  return payload;
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  const [evaluationData, setEvaluationData] = useState(null);
  const [humanScoreDrafts, setHumanScoreDrafts] = useState({});
  const [savingHumanScoreKey, setSavingHumanScoreKey] = useState(null);
  const [csvFile, setCsvFile] = useState(null);
  const [csvSource, setCsvSource] = useState('');
  const [csvLicense, setCsvLicense] = useState('');
  const [csvTemplates, setCsvTemplates] = useState([]);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState(null);
  const [datasetVersions, setDatasetVersions] = useState([]);
  const [datasetVersion, setDatasetVersion] = useState('v4');
  const [datasetSplit, setDatasetSplit] = useState('test');
  const [datasetRecords, setDatasetRecords] = useState([]);
  const [datasetPage, setDatasetPage] = useState(1);
  const [datasetTotalPages, setDatasetTotalPages] = useState(1);
  const [datasetTotal, setDatasetTotal] = useState(0);
  const [datasetLoading, setDatasetLoading] = useState(false);
  const [datasetSearch, setDatasetSearch] = useState('');
  const [datasetTopic, setDatasetTopic] = useState('');
  const [datasetCategory, setDatasetCategory] = useState('');
  const [datasetQuota, setDatasetQuota] = useState(null);
  const [datasetForm, setDatasetForm] = useState(EMPTY_DATASET_FORM);
  const [editingDatasetRecordId, setEditingDatasetRecordId] = useState(null);
  const [showDatasetForm, setShowDatasetForm] = useState(false);
  const [savingDatasetRecord, setSavingDatasetRecord] = useState(false);
  const [importingKnowledge, setImportingKnowledge] = useState(false);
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
  const isDatasetTab = activeTab === 'dataset';
  const isPatternsTab = activeTab === 'sentencePatterns';
  const isSessionExpiredError = /phiên.*hết hạn/i.test(error || '');

  useEffect(() => {
    if (!evaluationData?.records) return;
    const drafts = {};
    evaluationData.records.forEach((record) => {
      [['baseline', record.baseline], ['model-b', record.model_b]].forEach(([model, segment]) => {
        if (segment?.human_scores) {
          drafts[`${record.id}:${model}`] = { ...segment.human_scores };
        }
      });
    });
    setHumanScoreDrafts(drafts);
  }, [evaluationData]);
  const items = isDocumentTab ? documents : testCases;

  const fetchItems = useCallback(async () => {
    if (isOverviewTab) {
      const [documentResult, testCaseResult, researchResult, evaluationResult] = await Promise.all([
        listAIDocumentsApi(accessToken, { limit: 500 }),
        listAITestCasesApi(accessToken, { limit: 500 }),
        // Trạng thái nghiên cứu là dữ liệu bổ sung: lỗi không chặn tổng quan.
        getResearchStatusApi(accessToken).catch(() => null),
        getEvaluationResultsApi(accessToken).catch(() => null),
      ]);
      return {
        documents: documentResult.items,
        testCases: testCaseResult.items,
        researchStatus: researchResult,
        evaluationData: evaluationResult,
      };
    }

    return activeTab === 'documents'
      ? listAIDocumentsApi(accessToken)
      : listAITestCasesApi(accessToken);
  }, [accessToken, activeTab, isOverviewTab]);

  useEffect(() => {
    if (isVoiceTab || isInstructionsTab || isProhibitedTermsTab || isCsvImportTab || isDatasetTab || isPatternsTab) {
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
          setEvaluationData(result.evaluationData || null);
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
    isDatasetTab,
    isInstructionsTab,
    isOverviewTab,
    isPatternsTab,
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
        && tab !== 'dataset'
        && tab !== 'sentencePatterns'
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
  const visibleChartRows = chartRows.filter((row) => row.value > 0);
  const donutCircumference = 2 * Math.PI * 43;
  let donutOffset = 0;
  const donutSegments = splitStats
    .map((split) => ({
      ...split,
      total: split.documents + split.testCases,
      color: split.split === 'train'
        ? 'var(--admin-chart-blue)'
        : split.split === 'validation' ? 'var(--admin-chart-violet)' : 'var(--admin-chart-teal)',
    }))
    .filter((split) => split.total > 0)
    .map((split) => {
      const segment = { ...split, offset: donutOffset };
      donutOffset += (split.total / chartTotal) * donutCircumference;
      return segment;
    });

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

  useEffect(() => {
    if (!isDatasetTab) return undefined;
    let active = true;
    listDatasetVersionsApi(accessToken)
      .then((result) => {
        if (!active) return;
        setDatasetVersions(result.versions);
        if (result.versions.length && !result.versions.includes(datasetVersion)) {
          setDatasetVersion(result.versions[result.versions.length - 1]);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [accessToken, datasetVersion, isDatasetTab]);

  useEffect(() => {
    if (!isDatasetTab || !datasetVersions.includes(datasetVersion)) return undefined;
    let active = true;
    setDatasetLoading(true);
    listDatasetRecordsApi(accessToken, {
      version: datasetVersion,
      split: datasetSplit,
      page: datasetPage,
      pageSize: 20,
      q: datasetSearch,
      topic: datasetTopic,
      category: datasetCategory,
    })
      .then((result) => {
        if (!active) return;
        setDatasetRecords(result.items);
        setDatasetTotal(result.total);
        setDatasetTotalPages(result.total_pages);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setDatasetLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    accessToken, datasetCategory, datasetPage, datasetSearch, datasetSplit,
    datasetTopic, datasetVersion, datasetVersions, isDatasetTab,
  ]);

  async function refreshDatasetQuota() {
    if (datasetVersion !== 'v4') return;
    try {
      setDatasetQuota(await getDatasetQuotaApi(accessToken, datasetVersion));
    } catch {
      setDatasetQuota(null); // bản v4 chưa build: bảng hạn mức chỉ ẩn đi
    }
  }

  useEffect(() => {
    if (!isDatasetTab || datasetVersion !== 'v4' || !datasetVersions.includes(datasetVersion)) {
      return undefined;
    }
    let active = true;
    getDatasetQuotaApi(accessToken, datasetVersion)
      .then((result) => {
        if (active) setDatasetQuota(result);
      })
      .catch(() => {
        if (active) setDatasetQuota(null);
      });
    return () => {
      active = false;
    };
  }, [accessToken, datasetVersion, datasetVersions, isDatasetTab]);

  useEffect(() => {
    if (!isCsvImportTab) return undefined;
    let active = true;
    listDatasetCsvTemplatesApi(accessToken)
      .then((result) => {
        if (active) setCsvTemplates(result.templates || []);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [accessToken, isCsvImportTab]);

  async function downloadCsvTemplate(name) {
    setError('');
    try {
      saveBlob(await downloadDatasetCsvTemplateApi(accessToken, name), name);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function selectDatasetCell(topic, category) {
    setDatasetTopic(topic);
    setDatasetCategory(category);
    setDatasetPage(1);
  }

  async function reloadDatasetRecords() {
    void refreshDatasetQuota();
    const result = await listDatasetRecordsApi(accessToken, {
      version: datasetVersion,
      split: datasetSplit,
      page: datasetPage,
      pageSize: 20,
      q: datasetSearch,
      topic: datasetTopic,
      category: datasetCategory,
    });
    setDatasetTotal(result.total);
    setDatasetTotalPages(result.total_pages);
    if (!result.items.length && result.total > 0 && datasetPage > 1) {
      setDatasetPage(datasetPage - 1);
      return;
    }
    setDatasetRecords(result.items);
  }

  async function saveDatasetRecord(event) {
    event.preventDefault();
    setSavingDatasetRecord(true);
    setError('');
    setNotice('');
    try {
      const payload = datasetPayload(datasetForm, datasetVersion);
      if (editingDatasetRecordId) {
        await updateDatasetRecordApi(accessToken, datasetVersion, editingDatasetRecordId, payload);
      } else {
        await createDatasetRecordApi(accessToken, datasetVersion, payload);
      }
      setEditingDatasetRecordId(null);
      setShowDatasetForm(false);
      setDatasetForm(EMPTY_DATASET_FORM);
      await reloadDatasetRecords();
      setNotice(t('dashboard.admin.aiData.dataset.saved'));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingDatasetRecord(false);
    }
  }

  function editDatasetRecord(record) {
    setShowDatasetForm(true);
    setEditingDatasetRecordId(record.id);
    const v4Fields = Object.fromEntries(
      Object.keys(EMPTY_DATASET_FORM).map((field) => [field, record[field] ?? EMPTY_DATASET_FORM[field]]),
    );
    setDatasetForm({
      ...v4Fields,
      category: record.category || 'qa',
      topic: record.topic || 'general_travel',
      split: record.split || datasetSplit,
      usage: record.usage || 'trainable',
      is_correct: record.is_correct === true,
    });
    setError('');
  }

  async function deleteDatasetRecord(record) {
    if (!window.confirm(t('dashboard.admin.aiData.dataset.confirmDelete'))) return;
    setError('');
    try {
      await deleteDatasetRecordApi(accessToken, datasetVersion, record.id);
      await reloadDatasetRecords();
      setNotice(t('dashboard.admin.aiData.dataset.deleted'));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function saveHumanScore(recordId, model) {
    const key = `${recordId}:${model}`;
    const draft = humanScoreDrafts[key] || {};
    const payload = {};
    HUMAN_SCORE_FIELDS.forEach((field) => {
      const value = draft[field];
      payload[field] = value === '' || value === null || value === undefined ? null : Number(value);
    });
    setSavingHumanScoreKey(key);
    setError('');
    setNotice('');
    try {
      const saved = await putEvaluationScoreApi(accessToken, recordId, model, payload);
      setEvaluationData((previous) => (previous ? {
        ...previous,
        records: previous.records.map((record) => (record.id === recordId
          ? {
            ...record,
            [model === 'baseline' ? 'baseline' : 'model_b']: {
              ...record[model === 'baseline' ? 'baseline' : 'model_b'],
              human_scores: saved,
            },
          }
          : record)),
      } : previous));
      setNotice(t('dashboard.admin.aiData.evaluation.savedScore'));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingHumanScoreKey(null);
    }
  }

  function renderHumanScores(recordId, model) {
    const key = `${recordId}:${model}`;
    const draft = humanScoreDrafts[key] || {};
    return (
      <div className="ai-evaluation-scores">
        {HUMAN_SCORE_FIELDS.map((field) => (
          <label key={field}>
            {t(`dashboard.admin.aiData.evaluation.dim_${field}`)}
            <select
              value={draft[field] ?? ''}
              onChange={(event) => setHumanScoreDrafts((prev) => ({
                ...prev,
                [key]: { ...(prev[key] || {}), [field]: event.target.value },
              }))}
            >
              <option value="">—</option>
              <option value="0">0</option>
              <option value="1">1</option>
              <option value="2">2</option>
            </select>
          </label>
        ))}
        <button
          type="button"
          className="ai-data-primary-button ai-evaluation-save-score"
          disabled={savingHumanScoreKey === key}
          aria-busy={savingHumanScoreKey === key}
          onClick={() => void saveHumanScore(recordId, model)}
        >
          {t('dashboard.admin.aiData.evaluation.saveScore')}
        </button>
      </div>
    );
  }

  async function importDatasetToKnowledge() {
    setImportingKnowledge(true);
    setError('');
    setNotice('');
    try {
      const result = await importDatasetDocumentsApi(accessToken, datasetVersion);
      setNotice(t('dashboard.admin.aiData.dataset.importKnowledgeDone', {
        created: result.created,
        updated: result.updated,
        topics: result.topics?.length || 0,
      }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setImportingKnowledge(false);
    }
  }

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
        split: 'train', // v4 chia tập phân tầng, bỏ qua tập mặc định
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
      { key: 'dataset', label: t('dashboard.admin.aiData.dataset.tab') },
      { key: 'sentencePatterns', label: t('sentencePatterns.adminTab') },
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

  if (isDatasetTab) {
    const filteredRecords = datasetRecords;
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact page-header-actions-only">
          <div className="sr-only">
            <span className="admin-eyebrow">{t('dashboard.admin.aiData.eyebrow')}</span>
            <h1>{t('dashboard.admin.aiData.title')}</h1>
            <p>{t('dashboard.admin.aiData.description')}</p>
          </div>
        </div>
        <div className="ai-data-standalone-tabs">{renderTabs()}</div>
        {notice && <p className="ai-data-success" role="status">{notice}</p>}
        {error && !isSessionExpiredError && <p className="admin-error" role="alert">{error}</p>}

        <div className="admin-panel ai-data-distribution">
          <div className="admin-panel-heading">
            <div>
              <h2>{t('dashboard.admin.aiData.dataset.title')}</h2>
              <p>{t('dashboard.admin.aiData.dataset.description')}</p>
            </div>
            <button
              type="button"
              className={showDatasetForm ? 'ai-data-secondary-button' : 'ai-data-primary-button ai-dataset-add-button'}
              onClick={() => {
                setShowDatasetForm((prev) => !prev);
                if (showDatasetForm) {
                  setEditingDatasetRecordId(null);
                  setDatasetForm(EMPTY_DATASET_FORM);
                }
              }}
            >
              {!showDatasetForm && <Plus size={16} strokeWidth={2} aria-hidden="true" />}
              {showDatasetForm
                ? t('dashboard.admin.aiData.trainingExamples.cancelEdit')
                : t('dashboard.admin.aiData.dataset.add')}
            </button>
          </div>
          <div className="ai-data-form-grid">
            <Field label={t('dashboard.admin.aiData.dataset.version')}>
              <select
                value={datasetVersion}
                onChange={(event) => {
                  setDatasetVersion(event.target.value);
                  setDatasetPage(1);
                  setEditingDatasetRecordId(null);
                }}
              >
                {datasetVersions.map((version) => (
                  <option key={version} value={version}>{version}</option>
                ))}
              </select>
            </Field>
            <Field label={t('dashboard.admin.aiData.dataset.split')}>
              <SplitSelect
                value={datasetSplit}
                onChange={(event) => {
                  setDatasetSplit(event.target.value);
                  setDatasetPage(1);
                }}
                t={t}
              />
            </Field>
            <Field label={t('dashboard.admin.aiData.dataset.filterTopic')}>
              <select
                value={datasetTopic}
                onChange={(event) => selectDatasetCell(event.target.value, datasetCategory)}
              >
                <option value="">{t('dashboard.admin.aiData.dataset.allTopics')}</option>
                {DATASET_TOPICS.map((topic) => (
                  <option key={topic} value={topic}>{t(`dashboard.admin.aiData.dataset.topics.${topic}`)}</option>
                ))}
              </select>
            </Field>
            <Field label={t('dashboard.admin.aiData.dataset.filterCategory')}>
              <select
                value={datasetCategory}
                onChange={(event) => selectDatasetCell(datasetTopic, event.target.value)}
              >
                <option value="">{t('dashboard.admin.aiData.dataset.allCategories')}</option>
                {DATASET_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{t(`dashboard.admin.aiData.categories.${category}`)}</option>
                ))}
              </select>
            </Field>
            <Field label={t('dashboard.admin.aiData.dataset.search')} wide>
              <input
                value={datasetSearch}
                onChange={(event) => {
                  setDatasetSearch(event.target.value);
                  setDatasetPage(1);
                }}
                placeholder={t('dashboard.admin.aiData.dataset.searchPlaceholder')}
              />
            </Field>
          </div>
          {datasetVersion === 'v4' ? (
            <DatasetQuotaBoard
              quota={datasetQuota?.quota}
              pinyinAuto={datasetQuota?.pinyin_auto_records || 0}
              pinyinWarnings={datasetQuota?.pinyin_warnings || []}
              qualityWarnings={datasetQuota?.quality_warnings || []}
              activeTopic={datasetTopic}
              activeCategory={datasetCategory}
              onSelect={selectDatasetCell}
              t={t}
            />
          ) : (
            <p className="ai-data-rubric-help">{t('dashboard.admin.aiData.dataset.quota.unavailable')}</p>
          )}
          <p className="ai-data-rubric-help">
            {t('dashboard.admin.aiData.dataset.count', { count: datasetTotal })}
            {(datasetTopic || datasetCategory) && (
              <>
                {' · '}
                <button type="button" className="ai-dataset-clear-filter" onClick={() => selectDatasetCell('', '')}>
                  {t('dashboard.admin.aiData.dataset.quota.clearFilter')}
                </button>
              </>
            )}
          </p>
          <button
            type="button"
            className="ai-data-secondary-button"
            disabled={importingKnowledge}
            aria-busy={importingKnowledge}
            onClick={() => void importDatasetToKnowledge()}
          >
            <Database size={15} aria-hidden="true" />
            {t('dashboard.admin.aiData.dataset.importKnowledge')}
          </button>

          {showDatasetForm && datasetForm.category === 'dialogue' && (
            <p className="ai-data-rubric-help">{t('dashboard.admin.aiData.dataset.dialogueViaCsv')}</p>
          )}
          {showDatasetForm && datasetForm.category !== 'dialogue' && (
          <form onSubmit={saveDatasetRecord}>
            <div className="ai-data-form-grid">
              {datasetVersion === 'v4' && datasetForm.category === 'vocabulary' && (
                <>
                  <Field label={t('dashboard.admin.aiData.dataset.termZh')}>
                    <input required lang="zh-Hans" value={datasetForm.term_zh} maxLength={64}
                      onChange={(event) => setDatasetForm((prev) => ({ ...prev, term_zh: event.target.value }))} />
                  </Field>
                  <Field label={t('dashboard.admin.aiData.dataset.termPinyin')}>
                    <input value={datasetForm.term_pinyin} maxLength={128}
                      onChange={(event) => setDatasetForm((prev) => ({ ...prev, term_pinyin: event.target.value }))} />
                  </Field>
                  <Field label={t('dashboard.admin.aiData.dataset.termVi')}>
                    <input required value={datasetForm.term_vi} maxLength={255}
                      onChange={(event) => setDatasetForm((prev) => ({ ...prev, term_vi: event.target.value }))} />
                  </Field>
                  <Field label={t('dashboard.admin.aiData.dataset.partOfSpeech')}>
                    <select value={datasetForm.part_of_speech}
                      onChange={(event) => setDatasetForm((prev) => ({ ...prev, part_of_speech: event.target.value }))}>
                      <option value="">—</option>
                      {PARTS_OF_SPEECH.map((pos) => (
                        <option key={pos} value={pos}>{t(`dashboard.admin.aiData.dataset.partsOfSpeech.${pos}`)}</option>
                      ))}
                    </select>
                  </Field>
                </>
              )}
              {datasetVersion === 'v4' && datasetForm.category === 'grammar' && (
                <Field label={t('dashboard.admin.aiData.dataset.pattern')} wide>
                  <input required value={datasetForm.pattern} maxLength={255}
                    onChange={(event) => setDatasetForm((prev) => ({ ...prev, pattern: event.target.value }))} />
                </Field>
              )}
              {datasetVersion === 'v4' && datasetForm.category === 'correction' && (
                <>
                  <Field label={t('dashboard.admin.aiData.dataset.wrongZh')} wide>
                    <input required lang="zh-Hans" value={datasetForm.wrong_zh} maxLength={500}
                      onChange={(event) => setDatasetForm((prev) => ({ ...prev, wrong_zh: event.target.value }))} />
                  </Field>
                  <Field label={t('dashboard.admin.aiData.dataset.isCorrect')}>
                    <select value={datasetForm.is_correct ? 'yes' : 'no'}
                      onChange={(event) => {
                        const isCorrect = event.target.value === 'yes';
                        setDatasetForm((prev) => ({
                          ...prev,
                          is_correct: isCorrect,
                          error_type: isCorrect ? 'none' : (prev.error_type === 'none' ? 'other' : prev.error_type),
                          assistant_zh: isCorrect ? prev.wrong_zh : prev.assistant_zh,
                        }));
                      }}>
                      <option value="no">{t('dashboard.admin.aiData.dataset.no')}</option>
                      <option value="yes">{t('dashboard.admin.aiData.dataset.yes')}</option>
                    </select>
                  </Field>
                  <Field label={t('dashboard.admin.aiData.dataset.errorType')}>
                    <select value={datasetForm.error_type} disabled={datasetForm.is_correct}
                      onChange={(event) => setDatasetForm((prev) => ({ ...prev, error_type: event.target.value }))}>
                      {ERROR_TYPES.filter((type) => type !== 'none' || datasetForm.is_correct).map((type) => (
                        <option key={type} value={type}>{t(`dashboard.admin.aiData.dataset.errorTypes.${type}`)}</option>
                      ))}
                    </select>
                  </Field>
                </>
              )}
              <Field label={t('dashboard.admin.aiData.dataset.userText')} wide>
                <input
                  required={!(datasetVersion === 'v4' && Object.hasOwn(V4_CATEGORY_FIELDS, datasetForm.category))}
                  value={datasetForm.user_text}
                  maxLength={2000}
                  onChange={(event) => setDatasetForm((prev) => ({ ...prev, user_text: event.target.value }))} />
              </Field>
              <Field
                label={datasetVersion === 'v4' && ['vocabulary', 'grammar'].includes(datasetForm.category)
                  ? t('dashboard.admin.aiData.dataset.exampleZh')
                  : (datasetVersion === 'v4' && datasetForm.category === 'correction'
                    ? t('dashboard.admin.aiData.dataset.correctedZh')
                    : t('dashboard.admin.aiData.trainingExamples.answerZh'))}
                wide
              >
                <input required value={datasetForm.assistant_zh} maxLength={500}
                  onChange={(event) => setDatasetForm((prev) => ({ ...prev, assistant_zh: event.target.value }))} />
              </Field>
              <Field label={t('dashboard.admin.aiData.trainingExamples.answerPinyin')} wide>
                <input required value={datasetForm.assistant_pinyin} maxLength={500}
                  onChange={(event) => setDatasetForm((prev) => ({ ...prev, assistant_pinyin: event.target.value }))} />
              </Field>
              <Field label={t('dashboard.admin.aiData.trainingExamples.answerVi')} wide>
                <input required value={datasetForm.assistant_vi} maxLength={1000}
                  onChange={(event) => setDatasetForm((prev) => ({ ...prev, assistant_vi: event.target.value }))} />
              </Field>
              {datasetVersion === 'v4' && ['grammar', 'correction'].includes(datasetForm.category) && (
                <Field label={t('dashboard.admin.aiData.dataset.explanationVi')} wide>
                  <input required value={datasetForm.explanation_vi} maxLength={1000}
                    onChange={(event) => setDatasetForm((prev) => ({ ...prev, explanation_vi: event.target.value }))} />
                </Field>
              )}
              <Field label={t('dashboard.admin.aiData.dataset.category')}>
                <select value={datasetForm.category} disabled={Boolean(editingDatasetRecordId)}
                  onChange={(event) => setDatasetForm((prev) => ({ ...prev, category: event.target.value }))}>
                  {DATASET_CATEGORIES.filter((c) => c !== 'dialogue' || datasetForm.category === 'dialogue').map((c) => (
                    <option key={c} value={c}>{t(`dashboard.admin.aiData.categories.${c}`)}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('dashboard.admin.aiData.dataset.topic')}>
                <select value={datasetForm.topic}
                  onChange={(event) => setDatasetForm((prev) => ({ ...prev, topic: event.target.value }))}>
                  {DATASET_TOPICS.map((tp) => (
                    <option key={tp} value={tp}>{t(`dashboard.admin.aiData.dataset.topics.${tp}`)}</option>
                  ))}
                </select>
              </Field>
              {datasetVersion === 'v4' && ['missing_evidence', 'out_of_scope'].includes(datasetForm.category) && (
                <Field label={t('dashboard.admin.aiData.dataset.usage')}>
                  <select value={datasetForm.usage}
                    onChange={(event) => setDatasetForm((prev) => ({ ...prev, usage: event.target.value }))}>
                    {['trainable', 'evaluation_only'].map((usage) => (
                      <option key={usage} value={usage}>{t(`dashboard.admin.aiData.dataset.usages.${usage}`)}</option>
                    ))}
                  </select>
                </Field>
              )}
              {datasetVersion !== 'v4' && !editingDatasetRecordId && (
                <Field label={t('dashboard.admin.aiData.dataset.split')}>
                  <SplitSelect
                    value={datasetForm.split}
                    onChange={(event) => setDatasetForm((prev) => ({ ...prev, split: event.target.value }))}
                    t={t}
                  />
                </Field>
              )}
            </div>
            <div className="ai-data-form-footer">
              <button type="submit" className="ai-data-primary-button" disabled={savingDatasetRecord} aria-busy={savingDatasetRecord}>
                {savingDatasetRecord
                  ? t('dashboard.admin.aiData.trainingExamples.saving')
                  : (editingDatasetRecordId
                    ? t('dashboard.admin.aiData.trainingExamples.saveEdit')
                    : t('dashboard.admin.aiData.dataset.add'))}
              </button>
              {editingDatasetRecordId && (
                <button type="button" className="ai-data-secondary-button"
                  onClick={() => {
                    setEditingDatasetRecordId(null);
                    setDatasetForm(EMPTY_DATASET_FORM);
                  }}>
                  {t('dashboard.admin.aiData.trainingExamples.cancelEdit')}
                </button>
              )}
            </div>
          </form>
          )}

          {datasetLoading ? (
            <p className="ai-data-rubric-help">{t('dashboard.admin.loadingData')}</p>
          ) : filteredRecords.length ? (
            <div className="ai-data-table-card">
              {filteredRecords.map((record) => (
                <div key={record.id} className="admin-mini-row">
                  <div>
                    <strong>{record.user_text}</strong>
                    <small>
                      {record.id}
                      {' · '}{t(`dashboard.admin.aiData.categories.${record.category}`, record.category)}
                      {' · '}{t(`dashboard.admin.aiData.dataset.topics.${record.topic}`, record.topic)}
                      {record.usage === 'evaluation_only' && <> · {t('dashboard.admin.aiData.dataset.usages.evaluation_only')}</>}
                      {record.pinyin_auto && <span className="ai-dataset-badge is-warning">{t('dashboard.admin.aiData.dataset.pinyinAutoBadge')}</span>}
                      {record.category === 'correction' && record.is_correct && (
                        <span className="ai-dataset-badge">{t('dashboard.admin.aiData.dataset.correctBadge')}</span>
                      )}
                    </small>
                    {record.category === 'vocabulary' && record.term_zh && (
                      <small><span lang="zh-Hans">{record.term_zh}</span> ({record.term_pinyin}) — {record.term_vi}</small>
                    )}
                    {record.category === 'grammar' && record.pattern && (
                      <small><span lang="zh-Hans">{record.pattern}</span> — {record.explanation_vi}</small>
                    )}
                    {record.category === 'correction' && record.wrong_zh && (
                      <small>
                        <span lang="zh-Hans">{record.wrong_zh}</span>
                        {' → '}
                        {record.error_type && t(`dashboard.admin.aiData.dataset.errorTypes.${record.error_type}`, record.error_type)}
                        {record.explanation_vi && <> · {record.explanation_vi}</>}
                      </small>
                    )}
                    {record.category === 'dialogue' && record.turns ? (
                      <small>
                        {record.scenario_vi} · {record.role_user} / {record.role_assistant}
                        {' · '}{t('dashboard.admin.aiData.dataset.turns', { count: record.turns.length })}
                      </small>
                    ) : null}
                    <small><span lang="zh-Hans">{record.assistant_zh}</span> · {record.assistant_pinyin}</small>
                    <small>{record.assistant_vi}</small>
                  </div>
                  <button type="button" className="table-action" onClick={() => editDatasetRecord(record)}>
                    {t('dashboard.admin.aiData.trainingExamples.edit')}
                  </button>
                  <button type="button" className="table-action" onClick={() => void deleteDatasetRecord(record)}>
                    {t('dashboard.admin.aiData.trainingExamples.delete')}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="ai-data-rubric-help">{t('dashboard.admin.aiData.dataset.empty')}</p>
          )}

          {!datasetLoading && datasetTotalPages > 1 && (
            <div className="ai-dataset-pagination" aria-label={t('dashboard.admin.aiData.dataset.pagination')}>
              <button type="button" disabled>
                {t('dashboard.admin.aiData.dataset.pageOf', { page: datasetPage, total: datasetTotalPages })}
              </button>
              {Array.from({ length: Math.min(5, datasetTotalPages) }, (_, index) => {
                const start = Math.max(1, Math.min(datasetPage - 2, datasetTotalPages - 4));
                const pageNo = start + index;
                return (
                  <button
                    key={pageNo}
                    type="button"
                    className={pageNo === datasetPage ? 'is-active' : ''}
                    aria-current={pageNo === datasetPage ? 'page' : undefined}
                    onClick={() => setDatasetPage(pageNo)}
                  >
                    {pageNo}
                  </button>
                );
              })}
              <button
                type="button"
                disabled={datasetPage >= datasetTotalPages}
                onClick={() => setDatasetPage((prev) => Math.min(datasetTotalPages, prev + 1))}
              >
                {t('dashboard.admin.aiData.dataset.next')}
              </button>
              <button
                type="button"
                disabled={datasetPage >= datasetTotalPages}
                onClick={() => setDatasetPage(datasetTotalPages)}
              >
                {t('dashboard.admin.aiData.dataset.lastPage')}
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  if (isCsvImportTab) {
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact page-header-actions-only">
          <div className="sr-only">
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
        <section className="admin-panel ai-data-distribution ai-csv-templates" aria-labelledby="ai-csv-templates-title">
          <div className="admin-panel-heading">
            <div>
              <h2 id="ai-csv-templates-title">{t('dashboard.admin.aiData.csvImport.templatesTitle')}</h2>
              <p>{t('dashboard.admin.aiData.csvImport.templatesDescription')}</p>
            </div>
          </div>
          <div className="ai-csv-template-list">
            {csvTemplates.map((template) => {
              const label = t(`dashboard.admin.aiData.csvImport.templateNames.${template.name}`, template.name);
              return (
                <button
                  key={template.name}
                  type="button"
                  className={template.name.endsWith('.md') ? 'ai-data-primary-button' : 'ai-data-secondary-button'}
                  aria-label={t('dashboard.admin.aiData.csvImport.download', { name: template.name })}
                  onClick={() => void downloadCsvTemplate(template.name)}
                >
                  <Download size={15} aria-hidden="true" />
                  <span>{label}</span>
                  <small>{template.name}</small>
                </button>
              );
            })}
          </div>
        </section>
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
                {csvResult.quota_required ? (
                  <p>
                    {t('dashboard.admin.aiData.csvImport.quotaResult', {
                      present: csvResult.quota_present,
                      required: csvResult.quota_required,
                    })}
                  </p>
                ) : null}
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

  if (isPatternsTab) {
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact page-header-actions-only">
          <div className="sr-only">
            <span className="admin-eyebrow">{t('dashboard.admin.aiData.eyebrow')}</span>
            <h1>{t('dashboard.admin.aiData.title')}</h1>
            <p>{t('dashboard.admin.aiData.description')}</p>
          </div>
        </div>
        <div className="ai-data-standalone-tabs">{renderTabs()}</div>
        <div className="dashboard-card" style={{ padding: 20 }}>
          <SentencePatternManager accessToken={accessToken} isAdmin canExport />
        </div>
      </section>
    );
  }

  if (isVoiceTab) {
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact page-header-actions-only">
          <div className="sr-only">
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
        <div className="admin-page-heading compact page-header-actions-only">
          <div className="sr-only">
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
              <label className="ai-data-checkbox ai-training-enabled">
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
        <div className="admin-page-heading compact page-header-actions-only">
          <div className="sr-only">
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

  const researchStatusBar = researchStatus?.dataset_available || researchStatus?.model_a_available || researchStatus?.model_b_available ? (
  <div className="ai-research-status ai-research-status--top">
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
  ) : null;

  if (isOverviewTab) {
    return (
      <section className="admin-users-section ai-data-management">
        <SessionExpiredNotice open={isSessionExpiredError} />
        <div className="admin-page-heading compact page-header-actions-only">
          <div className="sr-only">
            <span className="admin-eyebrow">
              {t('dashboard.admin.aiData.eyebrow')}
            </span>
            <h1>{t('dashboard.admin.aiData.title')}</h1>
            <p>{t('dashboard.admin.aiData.description')}</p>
          </div>
        </div>

        <div className="ai-data-toolbar ai-data-overview-toolbar">
          {renderTabs()}
          <div className="page-toolbar-actions">
            <RefreshButton onRefresh={refreshItems} loading={loading} />
          </div>
        </div>
        {researchStatusBar}
        <div className="ai-data-notice" role="note">
          <Database size={19} aria-hidden="true" />
          <p>{t('dashboard.admin.aiData.currentModelNotice')}</p>
        </div>
        {error && !isSessionExpiredError && <p className="admin-error" role="alert">{error}</p>}

        <div
          ref={chartMotionRef}
          className="admin-chart-grid chart-motion admin-overview"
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
                <div className="ai-data-distribution-chart">
                  <div className="admin-donut-wrap ai-data-distribution-donut">
                    <svg className="admin-donut" viewBox="0 0 120 120" role="img" aria-label={t('dashboard.admin.aiData.dataDistributionTitle')}>
                      <circle className="admin-donut-track" cx="60" cy="60" r="43" />
                      <g transform="rotate(-90 60 60)">
                        {donutSegments.map((segment, index) => {
                          const dash = (segment.total / chartTotal) * donutCircumference;
                          return (
                            <circle
                              key={segment.split}
                              className="admin-donut-segment"
                              cx="60"
                              cy="60"
                              r="43"
                              stroke={segment.color}
                              style={{
                                '--donut-circumference': donutCircumference,
                                '--donut-dash': dash,
                                '--donut-gap': donutCircumference - dash,
                                '--donut-offset': -segment.offset,
                                '--chart-order': index,
                              }}
                            />
                          );
                        })}
                      </g>
                      <text className="admin-donut-total" x="60" y="57">{chartTotal}</text>
                      <text className="admin-donut-caption" x="60" y="73">{t('dashboard.admin.aiData.dataDistributionTotal')}</text>
                    </svg>
                  </div>
                <div className="admin-chart-breakdown">
                  {visibleChartRows.map((row, index) => {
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
                </div>
                <p className="admin-chart-note">
                  {t('dashboard.admin.aiData.dataDistributionNote', {
                    total: chartTotal,
                  })}
                </p>
                <DatasetPairplot accessToken={accessToken} />
                <p className="admin-chart-note">
                  {t('dashboard.admin.aiData.dataDistributionPairplot')}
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
            {!evaluationData?.summaries?.baseline && !evaluationData?.summaries?.['model-b'] && (
              <div className="ai-model-evaluation-placeholder" role="note">
                <strong>{t('dashboard.admin.aiData.modelEvaluationPending')}</strong>
                <p>{t('dashboard.admin.aiData.researchNotAvailable')}</p>
              </div>
            )}

            {evaluationData && (evaluationData.summaries?.baseline || evaluationData.summaries?.['model-b']) && (
              <div className="ai-evaluation-results">
                <div className="ai-evaluation-table-wrap">
                  <table className="data-table ai-evaluation-table">
                    <thead>
                      <tr>
                        <th>{t('dashboard.admin.aiData.evaluation.model')}</th>
                        <th>{t('dashboard.admin.aiData.evaluation.formatRate')}</th>
                        <th>{t('dashboard.admin.aiData.evaluation.semantic')}</th>
                        <th>{t('dashboard.admin.aiData.evaluation.charF1')}</th>
                        <th>{t('dashboard.admin.aiData.evaluation.scope')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {['baseline', 'model-b'].map((name) => {
                        const s = evaluationData.summaries[name];
                        if (!s) return null;
                        return (
                          <tr key={name}>
                            <td>{name === 'baseline' ? t('dashboard.admin.aiData.evaluation.baseline') : t('dashboard.admin.aiData.evaluation.modelB')}</td>
                            <td>{Number.isFinite(Number(s.format_rate)) ? `${Math.round(Number(s.format_rate) * 100)}%` : '—'}</td>
                            <td>{formatResearchMetric(s.avg_semantic_proxy)}</td>
                            <td>{formatResearchMetric(s.avg_semantic_char_f1, 3)}</td>
                            <td>{formatResearchMetric(s.avg_scope_handling)}</td>
                          </tr>
                        );
                      })}
                      {evaluationData.summaries['model-a'] && (
                        <tr>
                          <td>{t('dashboard.admin.aiData.evaluation.modelA')}</td>
                          <td colSpan={4}>
                            {t('dashboard.admin.aiData.evaluation.modelAPerplexity', {
                              value: formatResearchMetric(evaluationData.summaries['model-a'].test_perplexity),
                            })}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {evaluationData.records?.length > 0 && (
                  <div className="ai-evaluation-records">
                    {evaluationData.records.map((record) => (
                      <details key={record.id} className="ai-evaluation-record">
                        <summary>
                          {record.id} · {record.category} — {record.user_text}
                        </summary>
                        <p className="ai-evaluation-expected">
                          {t('dashboard.admin.aiData.evaluation.expected')}: <span lang="zh-Hans">{record.expected_zh}</span>
                        </p>
                        <div className="ai-evaluation-answers">
                          <div>
                            <strong>{t('dashboard.admin.aiData.evaluation.baseline')}</strong>
                            <p>{record.baseline?.answer || '—'}</p>
                            {record.baseline?.auto_scores && (
                              <small>
                                {t('dashboard.admin.aiData.evaluation.semantic')}: {record.baseline.auto_scores.semantic_correctness_proxy}
                                {' · '}F1: {formatResearchMetric(record.baseline.auto_scores.semantic_char_f1, 3)}
                              </small>
                            )}
                            {record.baseline && renderHumanScores(record.id, 'baseline')}
                          </div>
                          <div>
                            <strong>{t('dashboard.admin.aiData.evaluation.modelB')}</strong>
                            <p>{record.model_b?.answer || '—'}</p>
                            {record.model_b?.auto_scores && (
                              <small>
                                {t('dashboard.admin.aiData.evaluation.semantic')}: {record.model_b.auto_scores.semantic_correctness_proxy}
                                {' · '}F1: {formatResearchMetric(record.model_b.auto_scores.semantic_char_f1, 3)}
                              </small>
                            )}
                            {record.model_b && renderHumanScores(record.id, 'model-b')}
                          </div>
                        </div>
                        {record.model_a_continuation && (
                          <p className="ai-evaluation-expected">
                            {t('dashboard.admin.aiData.evaluation.modelA')}: <span lang="zh-Hans">{record.model_a_continuation}</span>
                          </p>
                        )}
                      </details>
                    ))}
                  </div>
                )}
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
      <div className="admin-page-heading compact page-header-actions-only">
        <div className="sr-only">
          <span className="admin-eyebrow">
            {t('dashboard.admin.aiData.eyebrow')}
          </span>
          <h1>{t('dashboard.admin.aiData.title')}</h1>
          <p>{t('dashboard.admin.aiData.description')}</p>
        </div>
      </div>

      <div className="ai-data-notice" role="note">
        <Database size={19} aria-hidden="true" />
        <p>{t('dashboard.admin.aiData.currentModelNotice')}</p>
      </div>

      <div className="ai-data-toolbar">
        {renderTabs()}
        <div className="page-toolbar-actions">
          <RefreshButton onRefresh={refreshItems} loading={loading} />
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
