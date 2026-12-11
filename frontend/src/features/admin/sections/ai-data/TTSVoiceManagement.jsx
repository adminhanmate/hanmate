import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import './TTSVoiceManagement.css';
import TransferProgress from '../../../../components/common/TransferProgress';
import { createTransferProgressReporter } from '../../../../services/api/transferProgress';
import {
  createAITTSVoiceApi,
  deleteAITTSModelApi,
  deleteAITTSVoiceApi,
  listAITTSModelsApi,
  listAITTSVoicesApi,
  previewAITTSModelApi,
  updateAITTSVoiceApi,
  uploadAITTSModelApi,
} from '../../aiDocuments.api';

const EMPTY_MODEL_FORM = {
  name: '',
  license: '',
  source_uri: '',
  model_file: null,
  voices_file: null,
};

function getGender(voiceId) {
  return voiceId.startsWith('zf_') ? 'female' : 'male';
}

function getVoiceName(voiceId) {
  return voiceId
    .replace(/^z[fm]_/, '')
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export default function TTSVoiceManagement({ accessToken }) {
  const { t } = useTranslation();
  const [models, setModels] = useState([]);
  const [voices, setVoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [uploadComplete, setUploadComplete] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modelFormOpen, setModelFormOpen] = useState(false);
  const [voiceModel, setVoiceModel] = useState(null);
  const [modelForm, setModelForm] = useState(EMPTY_MODEL_FORM);
  const [voiceForm, setVoiceForm] = useState({
    voice_id: '',
    display_name: '',
    gender: 'male',
  });
  const [previewingVoiceId, setPreviewingVoiceId] = useState(null);
  const previewAudioRef = useRef(null);
  const previewAbortRef = useRef(null);
  const previewRequestRef = useRef(0);

  const stopPreview = useCallback((updateUI = true) => {
    previewRequestRef.current += 1;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;

    const audio = previewAudioRef.current;
    previewAudioRef.current = null;
    if (audio) {
      const audioUrl = audio.src;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (audioUrl.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
    }

    if (updateUI) setPreviewingVoiceId(null);
  }, []);

  const refresh = useCallback(async () => {
    const [modelResult, voiceResult] = await Promise.all([
      listAITTSModelsApi(accessToken),
      listAITTSVoicesApi(accessToken),
    ]);
    setModels(modelResult.items);
    setVoices(voiceResult.items);
  }, [accessToken]);

  useEffect(() => {
    let active = true;
    Promise.all([
      listAITTSModelsApi(accessToken),
      listAITTSVoicesApi(accessToken),
    ])
      .then(([modelResult, voiceResult]) => {
        if (!active) return;
        setModels(modelResult.items);
        setVoices(voiceResult.items);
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
      stopPreview(false);
    };
  }, [accessToken, stopPreview]);

  function closeModelForm() {
    if (saving) return;
    setModelFormOpen(false);
    setModelForm(EMPTY_MODEL_FORM);
  }

  function openVoiceForm(model) {
    const availableVoiceIds = model.available_voice_ids.filter(
      (voiceId) => voiceId.startsWith('zf_') || voiceId.startsWith('zm_'),
    );
    const firstVoiceId = availableVoiceIds[0] || '';
    setVoiceModel(model);
    setVoiceForm({
      voice_id: firstVoiceId,
      display_name: firstVoiceId ? getVoiceName(firstVoiceId) : '',
      gender: firstVoiceId ? getGender(firstVoiceId) : 'male',
    });
    setError('');
  }

  function updateVoiceId(value) {
    setVoiceForm((current) => ({
      ...current,
      voice_id: value,
      display_name: getVoiceName(value),
      gender: getGender(value),
    }));
  }

  async function handleUploadModel(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    const totalBytes = (modelForm.model_file?.size || 0)
      + (modelForm.voices_file?.size || 0);
    setUploadProgress({
      loaded: 0,
      total: totalBytes,
      percent: totalBytes ? 0 : null,
      etaSeconds: null,
    });
    setUploadComplete(false);
    try {
      await uploadAITTSModelApi(accessToken, modelForm, {
        onUploadProgress: createTransferProgressReporter(setUploadProgress),
        onUploadComplete: () => setUploadComplete(true),
      });
      setNotice(t('dashboard.admin.aiData.tts.modelUploaded'));
      setModelFormOpen(false);
      setModelForm(EMPTY_MODEL_FORM);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUploadProgress(null);
      setUploadComplete(false);
      setSaving(false);
    }
  }

  async function handleAddVoice(event) {
    event.preventDefault();
    if (!voiceModel) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await createAITTSVoiceApi(accessToken, voiceModel.id, {
        model_id: voiceModel.id,
        voice_id: voiceForm.voice_id,
        display_name: voiceForm.display_name,
        gender: voiceForm.gender,
        language: 'zh',
        active: false,
      });
      setVoiceModel(null);
      setNotice(t('dashboard.admin.aiData.tts.voiceAdded'));
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleVoice(voice) {
    setError('');
    setNotice('');
    try {
      await updateAITTSVoiceApi(accessToken, voice.id, {
        display_name: voice.display_name,
        gender: voice.gender,
        active: !voice.active,
      });
      setNotice(t(
        voice.active
          ? 'dashboard.admin.aiData.tts.voiceDisabled'
          : 'dashboard.admin.aiData.tts.voiceEnabled',
      ));
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function deleteVoice(voice) {
    if (!window.confirm(t('dashboard.admin.aiData.tts.confirmDeleteVoice', {
      name: voice.display_name,
    }))) return;
    setError('');
    setNotice('');
    try {
      await deleteAITTSVoiceApi(accessToken, voice.id);
      setNotice(t('dashboard.admin.aiData.tts.voiceDeleted'));
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function deleteModel(model) {
    if (!window.confirm(t('dashboard.admin.aiData.tts.confirmDeleteModel', {
      name: model.name,
    }))) return;
    setError('');
    setNotice('');
    try {
      await deleteAITTSModelApi(accessToken, model.id);
      setNotice(t('dashboard.admin.aiData.tts.modelDeleted'));
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function previewVoice(modelId, voiceId) {
    stopPreview();
    const requestId = previewRequestRef.current;
    const abortController = new AbortController();
    previewAbortRef.current = abortController;
    setPreviewingVoiceId(voiceId);
    setError('');
    let audioUrl = '';
    let audio = null;
    let releaseAudio = () => {};

    try {
      audioUrl = await previewAITTSModelApi(
        accessToken,
        modelId,
        voiceId,
        abortController.signal,
      );
      if (requestId !== previewRequestRef.current) {
        URL.revokeObjectURL(audioUrl);
        return;
      }

      audio = new Audio(audioUrl);
      previewAudioRef.current = audio;
      let released = false;
      releaseAudio = () => {
        if (released) return;
        released = true;
        if (previewAudioRef.current === audio) {
          previewAudioRef.current = null;
          if (requestId === previewRequestRef.current) {
            setPreviewingVoiceId(null);
          }
        }
        URL.revokeObjectURL(audioUrl);
      };
      audio.onended = releaseAudio;
      audio.onerror = () => {
        if (requestId !== previewRequestRef.current) return;
        releaseAudio();
        setError(t('dashboard.admin.aiData.tts.previewFailed'));
      };
      await audio.play();
    } catch (requestError) {
      if (requestId !== previewRequestRef.current) return;
      releaseAudio();
      if (!audio && audioUrl) URL.revokeObjectURL(audioUrl);
      setPreviewingVoiceId(null);
      if (requestError.name !== 'AbortError') setError(requestError.message);
    } finally {
      if (previewAbortRef.current === abortController) {
        previewAbortRef.current = null;
      }
    }
  }

  const genderLabel = (gender) => t(`dashboard.admin.aiData.tts.${gender}`);

  return (
    <section className="tts-voice-management">
      <div className="ai-data-notice" role="note">
        <Volume2 size={19} aria-hidden="true" />
        <p>{t('dashboard.admin.aiData.tts.notice')}</p>
      </div>
      <div className="tts-preview-script" role="note">
        <strong>{t('dashboard.admin.aiData.tts.previewScriptTitle')}</strong>
        <strong>{t('dashboard.admin.aiData.tts.previewScriptMaleLabel')}</strong>
        <p lang="zh-CN">
          {t('dashboard.admin.aiData.tts.previewScriptChineseMale')}
        </p>
        <p>{t('dashboard.admin.aiData.tts.previewScriptMeaningMale')}</p>
        <strong>{t('dashboard.admin.aiData.tts.previewScriptFemaleLabel')}</strong>
        <p lang="zh-CN">
          {t('dashboard.admin.aiData.tts.previewScriptChineseFemale')}
        </p>
        <p>{t('dashboard.admin.aiData.tts.previewScriptMeaningFemale')}</p>
      </div>

      <div className="ai-data-toolbar">
        <div>
          <h2 className="tts-voice-heading">
            {t('dashboard.admin.aiData.tts.modelsTitle')}
          </h2>
          <p className="ai-data-subtext">
            {t('dashboard.admin.aiData.tts.modelsDescription')}
          </p>
        </div>
        <div className="tts-voice-toolbar-actions">
          <button
            type="button"
            className="ai-data-secondary-button"
            onClick={() => {
              setLoading(true);
              refresh()
                .catch((requestError) => setError(requestError.message))
                .finally(() => setLoading(false));
            }}
            disabled={loading}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {t('dashboard.admin.refresh')}
          </button>
          <button
            type="button"
            className="ai-data-primary-button"
            onClick={() => {
              setModelForm(EMPTY_MODEL_FORM);
              setError('');
              setModelFormOpen(true);
            }}
          >
            <Upload size={16} aria-hidden="true" />
            {t('dashboard.admin.aiData.tts.uploadModel')}
          </button>
        </div>
      </div>

      {notice && <p className="ai-data-success" role="status">{notice}</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}

      <div className="admin-table-card ai-data-table-card">
        {loading && models.length === 0 ? (
          <p className="tts-voice-empty">{t('dashboard.admin.loadingData')}</p>
        ) : models.length === 0 ? (
          <p className="tts-voice-empty">
            {t('dashboard.admin.aiData.tts.noModels')}
          </p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-users-table ai-data-table">
              <thead>
                <tr>
                  <th>{t('dashboard.admin.aiData.tts.modelName')}</th>
                  <th>{t('dashboard.admin.aiData.license')}</th>
                  <th>{t('dashboard.admin.aiData.tts.availableSpeakers')}</th>
                  <th>{t('dashboard.admin.aiData.tts.registeredVoices')}</th>
                  <th>{t('dashboard.admin.tableActions')}</th>
                </tr>
              </thead>
              <tbody>
                {models.map((model) => (
                  <tr key={model.id}>
                    <td>
                      <strong>{model.name}</strong>
                      <small className="ai-data-subtext">
                        {model.source_uri || t('dashboard.admin.aiData.tts.localModel')}
                      </small>
                    </td>
                    <td>{model.license}</td>
                    <td>
                      {model.available_voice_ids
                        .filter((voiceId) => voiceId.startsWith('zf_') || voiceId.startsWith('zm_'))
                        .length}
                    </td>
                    <td>{model.voice_count}</td>
                    <td>
                      <div className="ai-data-row-actions">
                        <button
                          type="button"
                          onClick={() => openVoiceForm(model)}
                          disabled={!model.available_voice_ids.some(
                            (voiceId) => voiceId.startsWith('zf_') || voiceId.startsWith('zm_'),
                          )}
                        >
                          <Plus size={15} aria-hidden="true" />
                          {t('dashboard.admin.aiData.tts.addVoice')}
                        </button>
                        <button
                          type="button"
                          className="is-danger"
                          onClick={() => deleteModel(model)}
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

      <h2 className="tts-voice-heading tts-voice-catalog-heading">
        {t('dashboard.admin.aiData.tts.catalogTitle')}
      </h2>
      <div className="admin-table-card ai-data-table-card">
        {voices.length === 0 ? (
          <p className="tts-voice-empty">
            {t('dashboard.admin.aiData.tts.noVoices')}
          </p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-users-table ai-data-table">
              <thead>
                <tr>
                  <th>{t('dashboard.admin.aiData.tts.voiceName')}</th>
                  <th>{t('dashboard.admin.aiData.tts.genderLabel')}</th>
                  <th>{t('dashboard.admin.aiData.tts.speakerId')}</th>
                  <th>{t('dashboard.admin.aiData.tts.modelName')}</th>
                  <th>{t('dashboard.admin.aiData.tts.voiceStatus')}</th>
                  <th>{t('dashboard.admin.tableActions')}</th>
                </tr>
              </thead>
              <tbody>
                {voices.map((voice) => (
                  <tr key={voice.id}>
                    <td><strong>{voice.display_name}</strong></td>
                    <td>{genderLabel(voice.gender)}</td>
                    <td><code>{voice.voice_id}</code></td>
                    <td>{voice.model_name}</td>
                    <td>
                      <span className="ai-data-pill">
                        {t(voice.active
                          ? 'dashboard.admin.aiData.tts.active'
                          : 'dashboard.admin.aiData.tts.inactive')}
                      </span>
                    </td>
                    <td>
                      <div className="ai-data-row-actions">
                        <button
                          type="button"
                          onClick={() => previewVoice(voice.model_id, voice.voice_id)}
                          disabled={previewingVoiceId === voice.voice_id}
                        >
                          <Play size={15} aria-hidden="true" />
                          {previewingVoiceId === voice.voice_id
                            ? t('dashboard.admin.aiData.tts.previewing')
                            : t('dashboard.admin.aiData.tts.preview')}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleVoice(voice)}
                        >
                          {t(voice.active
                            ? 'dashboard.admin.aiData.tts.disable'
                            : 'dashboard.admin.aiData.tts.enable')}
                        </button>
                        <button
                          type="button"
                          className="is-danger"
                          onClick={() => deleteVoice(voice)}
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

      {modelFormOpen && (
        <div className="ai-data-modal-backdrop">
          <section
            className="ai-data-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tts-model-form-title"
          >
            <div className="ai-data-modal-header">
              <div>
                <span className="admin-eyebrow">
                  {t('dashboard.admin.aiData.tts.eyebrow')}
                </span>
                <h2 id="tts-model-form-title">
                  {t('dashboard.admin.aiData.tts.uploadModel')}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeModelForm}
                aria-label={t('dashboard.admin.aiData.closeForm')}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <form
              onSubmit={handleUploadModel}
              encType="multipart/form-data"
            >
              <div className="ai-data-form-grid">
                <Field label={t('dashboard.admin.aiData.tts.modelName')}>
                  <input
                    required
                    maxLength="255"
                    value={modelForm.name}
                    onChange={(event) => setModelForm({
                      ...modelForm,
                      name: event.target.value,
                    })}
                  />
                </Field>
                <Field label={t('dashboard.admin.aiData.license')}>
                  <input
                    required
                    maxLength="255"
                    value={modelForm.license}
                    onChange={(event) => setModelForm({
                      ...modelForm,
                      license: event.target.value,
                    })}
                  />
                </Field>
                <Field label={t('dashboard.admin.aiData.source')} wide>
                  <input
                    type="url"
                    maxLength="1024"
                    value={modelForm.source_uri}
                    onChange={(event) => setModelForm({
                      ...modelForm,
                      source_uri: event.target.value,
                    })}
                  />
                </Field>
                <Field label={t('dashboard.admin.aiData.tts.onnxFile')} wide>
                  <input
                    type="file"
                    accept=".onnx"
                    required
                    onChange={(event) => setModelForm({
                      ...modelForm,
                      model_file: event.target.files?.[0] || null,
                    })}
                  />
                </Field>
                <Field label={t('dashboard.admin.aiData.tts.voicePackFile')} wide>
                  <input
                    type="file"
                    accept=".bin"
                    required
                    onChange={(event) => setModelForm({
                      ...modelForm,
                      voices_file: event.target.files?.[0] || null,
                    })}
                  />
                </Field>
              </div>
              <p className="ai-data-rubric-help">
                {t('dashboard.admin.aiData.tts.uploadHelp')}
              </p>
              {uploadProgress && (
                <TransferProgress
                  direction="upload"
                  progress={uploadProgress}
                  processing={uploadComplete}
                />
              )}
              {error && <p className="admin-error" role="alert">{error}</p>}
              <div className="ai-data-form-footer">
                <button
                  type="button"
                  className="ai-data-secondary-button"
                  onClick={closeModelForm}
                  disabled={saving}
                >
                  {t('dashboard.admin.aiData.cancel')}
                </button>
                <button
                  type="submit"
                  className="ai-data-primary-button"
                  disabled={saving}
                >
                  {saving
                    ? t('dashboard.admin.aiData.saving')
                    : t('dashboard.admin.aiData.tts.upload')}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {voiceModel && (
        <div className="ai-data-modal-backdrop">
          <section
            className="ai-data-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tts-voice-form-title"
          >
            <div className="ai-data-modal-header">
              <div>
                <span className="admin-eyebrow">{voiceModel.name}</span>
                <h2 id="tts-voice-form-title">
                  {t('dashboard.admin.aiData.tts.addVoice')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setVoiceModel(null)}
                aria-label={t('dashboard.admin.aiData.closeForm')}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleAddVoice}>
              <div className="ai-data-form-grid">
                <Field label={t('dashboard.admin.aiData.tts.speakerId')}>
                  <select
                    required
                    value={voiceForm.voice_id}
                    onChange={(event) => updateVoiceId(event.target.value)}
                  >
                    {voiceModel.available_voice_ids
                      .filter((voiceId) => voiceId.startsWith('zf_') || voiceId.startsWith('zm_'))
                      .map((voiceId) => (
                        <option key={voiceId} value={voiceId}>
                          {voiceId} — {genderLabel(getGender(voiceId))}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label={t('dashboard.admin.aiData.tts.genderLabel')}>
                  <select value={voiceForm.gender} disabled>
                    <option value="male">{genderLabel('male')}</option>
                    <option value="female">{genderLabel('female')}</option>
                  </select>
                </Field>
                <Field label={t('dashboard.admin.aiData.tts.voiceName')} wide>
                  <input
                    required
                    maxLength="120"
                    value={voiceForm.display_name}
                    onChange={(event) => setVoiceForm({
                      ...voiceForm,
                      display_name: event.target.value,
                    })}
                  />
                </Field>
              </div>
              <p className="ai-data-rubric-help">
                {t('dashboard.admin.aiData.tts.activationHelp')}
              </p>
              {error && <p className="admin-error" role="alert">{error}</p>}
              <div className="ai-data-form-footer">
                <button
                  type="button"
                  className="ai-data-secondary-button"
                  onClick={() => setVoiceModel(null)}
                  disabled={saving}
                >
                  {t('dashboard.admin.aiData.cancel')}
                </button>
                <button
                  type="submit"
                  className="ai-data-primary-button"
                  disabled={saving || !voiceForm.voice_id}
                >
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

function Field({ label, wide = false, children }) {
  return (
    <label className={`ai-data-field ${wide ? 'ai-data-field--wide' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
