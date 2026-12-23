import { Fragment, useEffect, useRef, useState } from 'react';
import {
  useNavigate as useRouterNavigate,
  useSearchParams,
} from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  Clock3,
  Eye,
  EyeOff,
  BookCheck,
  Gauge,
  ListTree,
  MessageCircle,
  Mic,
  MicOff,
  Plus,
  Volume2,
} from 'lucide-react';
import { getReplyBadge } from '../replyConfidence';
import SentenceStructure from './SentenceStructure';
import SentencePractice from './SentencePractice';
import {
  AI_SCENARIOS,
  findScenario,
} from '../ai.config';
import {
  createConversation,
  getAIUserPreferences,
  getConversation,
  listConversations,
  listTTSVoices,
  sendConversationTurnStream,
  sendVoiceTurnStream,
  startConversation,
  synthesizeSpeech,
  updateAIUserPreferences,
  warmupAIModel,
  warmupSpeechRecognition,
} from '../services/ai.api';
import TransferProgress from '../../../components/common/TransferProgress';
import { dismissComposerKeyboard, useComposerKeyboardFix } from '../mobileKeyboard';
import HanMateAvatar from './HanMateAvatar';
import './AIExperience.css';

const screens = {
  home: 'home',
  chooseMode: 'choose-mode',
  chooseScenario: 'choose-scenario',
  randomTalk: 'random-talk',
  story: 'story',
  practice: 'sentence-practice',
  conversation: 'conversation',
  history: 'conversation-history',
  settings: 'settings',
};
const screenValues = new Set(Object.values(screens));
const AI_SCREEN_PARAM = 'aiScreen';
const AI_CONVERSATION_PARAM = 'aiConversation';
const AI_HISTORY_PARAM = 'aiHistory';

function getScreenFromSearch(searchParams, fallback) {
  const savedScreen = searchParams.get(AI_SCREEN_PARAM);
  return screenValues.has(savedScreen) ? savedScreen : fallback;
}

function getHistoryFromSearch(searchParams) {
  return (searchParams.get(AI_HISTORY_PARAM) || '')
    .split(',')
    .filter((savedScreen) => screenValues.has(savedScreen))
    .slice(-20);
}

const READING_SPEED_OPTIONS = [
  { value: 0.6, label: 'Chậm 0,6×' },
  { value: 0.8, label: 'Vừa 0,8×' },
  { value: 1, label: 'Bình thường 1×' },
];
const DEFAULT_READING_SPEED = 0.8;
const HISTORY_PAGE_SIZE = 100;

const expressionLabels = {
  greeting: 'Xin chào · 你好',
  idle: 'Sẵn sàng trò chuyện',
  listening: 'Đang lắng nghe bạn',
  thinking: 'Đang suy nghĩ',
  speaking: 'Đang trả lời',
  encouraging: 'Đang động viên bạn',
  happy: 'Vui vẻ',
  sad: 'Đồng cảm',
  surprised: 'Ngạc nhiên',
};

const expressionImages = {
  greeting: 'waving',
  idle: 'idle',
  listening: 'listening',
  thinking: 'thinking',
  speaking: 'speaking',
  encouraging: 'encouraging',
  happy: 'happy',
  sad: 'sad',
  surprised: 'surprised',
};

function getExpressionImage(expression) {
  return expressionImages[expression] || 'happy';
}

function getConversationExpression(messages, { busy, recording, speaking }) {
  if (recording) return 'listening';
  if (busy) return 'thinking';
  if (speaking) return 'speaking';

  const latestMessage = [...messages]
    .reverse()
    .find((message) => message.role === 'assistant' || message.role === 'user');
  if (!latestMessage) return 'greeting';
  if (latestMessage.role === 'user') return 'listening';

  const content = String(latestMessage.content || '');
  if (
    latestMessage.task_type === 'address_preference_clarification'
    || /góp ý|cần sửa|chưa đúng|改正|错误|不对/i.test(content)
  ) return 'encouraging';
  if (/抱歉|对不起|难过|遗憾|xin lỗi|rất tiếc|buồn/i.test(content)) {
    return 'sad';
  }
  if (/没想到|意外|惊讶|bất ngờ|ngạc nhiên/i.test(content)) {
    return 'surprised';
  }
  if (/[?？]\s*$/.test(content.trim())) return 'listening';
  return 'happy';
}

const defaultVoiceProfiles = {
  male: {
    name: 'Vương Lâm: 王林 (Wáng Lín)',
    ttsVoiceId: '',
    voiceSource: 'server',
    browserVoiceURI: '',
  },
  female: {
    name: 'Lý Mộ Uyển: 李慕婉 (Lǐ Mùwǎn)',
    ttsVoiceId: '',
    voiceSource: 'server',
    browserVoiceURI: '',
  },
};

function createDefaultVoiceSettings() {
  return {
    activeProfile: 'male',
    profiles: {
      male: { ...defaultVoiceProfiles.male },
      female: { ...defaultVoiceProfiles.female },
    },
  };
}

function loadVoiceSettings() {
  const savedSettings = window.localStorage.getItem('aiVoiceSettings');
  if (!savedSettings) {
    const defaults = createDefaultVoiceSettings();
    const legacyName = window.localStorage.getItem('aiChatbotName')?.trim();
    if (legacyName && legacyName !== 'HanMate') {
      defaults.profiles.male.name = legacyName;
    }
    return defaults;
  }

  let parsedSettings;
  try {
    parsedSettings = JSON.parse(savedSettings);
  } catch {
    return createDefaultVoiceSettings();
  }

  const savedProfiles = parsedSettings?.profiles || {};
  const normalizeProfile = (profile, fallback) => ({
    name: typeof profile?.name === 'string' && profile.name.trim()
      ? profile.name
      : fallback.name,
    ttsVoiceId: typeof profile?.ttsVoiceId === 'string'
      ? profile.ttsVoiceId
      : '',
    voiceSource: profile?.voiceSource === 'browser' ? 'browser' : 'server',
    browserVoiceURI: typeof profile?.browserVoiceURI === 'string'
      ? profile.browserVoiceURI
      : '',
  });

  return {
    activeProfile: parsedSettings?.activeProfile === 'female' ? 'female' : 'male',
    profiles: {
      male: normalizeProfile(savedProfiles.male, defaultVoiceProfiles.male),
      female: normalizeProfile(savedProfiles.female, defaultVoiceProfiles.female),
    },
  };
}

function loadVietnameseVisibility() {
  return window.localStorage.getItem('aiShowVietnamese') !== 'false';
}

function loadPinyinVisibility() {
  return window.localStorage.getItem('aiShowPinyin') !== 'false';
}

// Phần tách câu theo cấu trúc câu: tắt mặc định, người học bật khi cần.
function loadStructureVisibility() {
  return window.localStorage.getItem('aiShowStructure') === 'true';
}

function loadReadingSpeed() {
  const savedSpeed = Number(window.localStorage.getItem('aiReadingSpeed'));
  return READING_SPEED_OPTIONS.some((option) => option.value === savedSpeed)
    ? savedSpeed
    : DEFAULT_READING_SPEED;
}

function parseAssistantContent(content) {
  const parsed = { chinese: [], pinyin: [], vietnamese: [] };
  let currentField = 'chinese';
  const markerPattern = /(?:pinyin|拼音|tiếng\s+việt|越南语|vietnamese(?:\s+meaning)?)\s*[:：]/gi;

  function append(field, value) {
    const normalized = value.trim().replace(/^[|/／\s]+|[|/／\s]+$/g, '');
    if (normalized) parsed[field].push(normalized);
  }

  String(content || '').split(/\r?\n/).forEach((rawLine) => {
    let line = rawLine.trim();
    if (!line) return;

    const correction = line.match(/^Góp ý(?:\s*\(Tiếng Việt\))?\s*[:：]\s*(.*)$/i);
    if (correction) {
      append('vietnamese', `Góp ý: ${correction[1]}`);
      currentField = 'vietnamese';
      return;
    }

    line = line.replace(/^(?:中文|汉语|Chinese)\s*[:：]\s*/i, '');
    const markers = Array.from(line.matchAll(markerPattern));
    if (markers.length) {
      append(currentField, line.slice(0, markers[0].index));
      markers.forEach((marker, index) => {
        const label = marker[0].toLowerCase();
        const field = label.includes('pinyin') || label.includes('拼音')
          ? 'pinyin'
          : 'vietnamese';
        const valueStart = marker.index + marker[0].length;
        const valueEnd = markers[index + 1]?.index ?? line.length;
        append(field, line.slice(valueStart, valueEnd));
        currentField = field;
      });
      return;
    }

    if (/^(?:pinyin|拼音)\s*[:：]/i.test(line)) {
      currentField = 'pinyin';
      line = line.replace(/^(?:pinyin|拼音)\s*[:：]\s*/i, '');
    } else if (/^(?:tiếng\s+việt|越南语|vietnamese(?:\s+meaning)?)\s*[:：]/i.test(line)) {
      currentField = 'vietnamese';
      line = line.replace(/^(?:tiếng\s+việt|越南语|vietnamese(?:\s+meaning)?)\s*[:：]\s*/i, '');
    }
    append(currentField, line);
  });

  const chineseContent = parsed.chinese.join(' ').trim();
  if (
    chineseContent
    && !/\p{Script=Han}/u.test(chineseContent)
    && !parsed.pinyin.length
    && !parsed.vietnamese.length
  ) {
    parsed.vietnamese.push(chineseContent);
    parsed.chinese = [];
  }

  return {
    chinese: parsed.chinese.join(' ').trim(),
    pinyin: parsed.pinyin.join(' ').trim(),
    vietnamese: parsed.vietnamese.join(' ').trim(),
  };
}

function getChineseSpeechText(content) {
  const { chinese } = parseAssistantContent(content);
  return Array.from(chinese)
    .filter((character) => /[\p{Script=Han}\p{P}\p{Z}\p{N}]/u.test(character))
    .join('')
    .trim();
}

// Lỗi từ ai.api.js đã được chuyển sang câu phù hợp với vai trò (xem services/aiErrors.js).
function getUserFacingAIError(error) {
  return error?.message || 'Đã xảy ra lỗi khi kết nối với AI.';
}

function getChineseWordTokens(text) {
  const isHan = /\p{Script=Han}/u;
  if (typeof Intl.Segmenter === 'function') {
    return Array.from(
      new Intl.Segmenter('zh', { granularity: 'word' }).segment(text),
    )
      .filter(({ segment }) => isHan.test(segment))
      .map(({ segment, index }) => ({
        text: segment,
        start: index,
        end: index + segment.length,
        weight: Array.from(segment).filter((character) => isHan.test(character)).length,
      }));
  }

  let offset = 0;
  return Array.from(text).flatMap((character) => {
    const start = offset;
    offset += character.length;
    return isHan.test(character)
      ? [{ text: character, start, end: offset, weight: 1 }]
      : [];
  });
}

function findSpeakingWordIndex(tokens, progress) {
  const totalWeight = tokens.reduce((total, token) => total + token.weight, 0);
  let remainingWeight = Math.min(
    totalWeight - Number.EPSILON,
    Math.max(0, progress) * totalWeight,
  );
  const index = tokens.findIndex((token) => {
    remainingWeight -= token.weight;
    return remainingWeight < 0;
  });
  return index < 0 ? tokens.length - 1 : index;
}

function renderHighlightedChinese(text, speechHighlight, onWordClick = null) {
  const tokens = getChineseWordTokens(text);
  if (!tokens.length) return text;

  const wordIndex = speechHighlight?.wordIndex;
  return (
    <>
      {tokens.map((token, index) => (
        <Fragment key={token.start}>
          {text.slice(index === 0 ? 0 : tokens[index - 1].end, token.start)}
          <button
            type="button"
            className={index === wordIndex
              ? 'ai-spoken-word ai-spoken-word-active'
              : 'ai-spoken-word'}
            data-ai-word-index={index}
            onClick={onWordClick ? (event) => {
              event.stopPropagation();
              onWordClick(index, token);
            } : undefined}
            aria-label={`Nghe riêng từ ${token.text}`}
            title="Bấm để nghe riêng từ này"
          >
            {token.text}
          </button>
        </Fragment>
      ))}
      {text.slice(tokens[tokens.length - 1].end)}
    </>
  );
}

export default function AIExperience({
  accessToken,
  initialScreen = screens.home,
  studentName = 'Hải',
  studentAvatarUrl = '',
}) {
  const navigateRoute = useRouterNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  useComposerKeyboardFix();
  const [restoreConversationId] = useState(
    () => searchParams.get(AI_CONVERSATION_PARAM) || '',
  );
  const [screen, setScreen] = useState(
    () => getScreenFromSearch(searchParams, initialScreen),
  );
  const [history, setHistory] = useState(
    () => getHistoryFromSearch(searchParams),
  );
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [sessionRestored, setSessionRestored] = useState(
    () => !restoreConversationId,
  );
  const [savedConversations, setSavedConversations] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(
    () => screen === screens.history,
  );
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [historyReloadKey, setHistoryReloadKey] = useState(0);
  const [recording, setRecording] = useState(false);
  const [voiceUploadProgress, setVoiceUploadProgress] = useState(null);
  const [voiceUploadComplete, setVoiceUploadComplete] = useState(false);
  const [error, setError] = useState('');
  const [voiceSettings, setVoiceSettings] = useState(loadVoiceSettings);
  const [showVietnamese, setShowVietnamese] = useState(loadVietnameseVisibility);
  const [showPinyin, setShowPinyin] = useState(loadPinyinVisibility);
  const [showStructure, setShowStructure] = useState(loadStructureVisibility);
  const [readingSpeed, setReadingSpeed] = useState(loadReadingSpeed);
  const [ttsVoices, setTTSVoices] = useState([]);
  const [browserVoices, setBrowserVoices] = useState([]);
  const [ttsVoicesLoaded, setTTSVoicesLoaded] = useState(false);
  const [textModelReady, setTextModelReady] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [addressPreferences, setAddressPreferences] = useState({
    assistant_pronoun: 'mình',
    user_pronoun: 'bạn',
  });
  const [speechHighlight, setSpeechHighlight] = useState(null);
  const [startConfirmationOpen, setStartConfirmationOpen] = useState(false);
  const [pendingAutoSpeech, setPendingAutoSpeech] = useState(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const audioRef = useRef(null);
  const speechCacheRef = useRef(new Map());
  const playbackUnlockRef = useRef(null);
  const speakChineseRef = useRef(null);
  const speechAbortRef = useRef(null);
  const speechRequestRef = useRef(0);
  const autoSpeechRequestRef = useRef(0);
  const messageListRef = useRef(null);
  const pendingSequenceRef = useRef(0);
  const asrWarmupRef = useRef(null);
  const activeProfile = voiceSettings.profiles[voiceSettings.activeProfile];
  const chatbotName = activeProfile.name;
  const expectedVoiceGender = voiceSettings.activeProfile;
  const selectableTTSVoices = ttsVoices.filter(
    (voice) => voice.gender === expectedVoiceGender,
  );
  const selectedVoice = selectableTTSVoices.find(
    (voice) => String(voice.id) === activeProfile.ttsVoiceId,
  ) || selectableTTSVoices[0];
  const selectedVoiceId = selectedVoice
    ? String(selectedVoice.id)
    : '';
  const useBrowserVoice = activeProfile.voiceSource === 'browser';
  const selectedBrowserVoice = browserVoices.find(
    (voice) => voice.voiceURI === activeProfile.browserVoiceURI,
  ) || browserVoices[0];
  const character = voiceSettings.activeProfile === 'female'
    ? 'li-muwan'
    : 'wang-lin';

  function cancelAutoSpeech() {
    autoSpeechRequestRef.current += 1;
    setPendingAutoSpeech(null);
  }

  function getPreparedSpeechEntry(content, voiceId) {
    const text = getChineseSpeechText(content);
    if (!text || !voiceId) return null;

    const key = `${voiceId}:${text}`;
    const cached = speechCacheRef.current.get(key);
    if (cached) return cached;

    speechCacheRef.current.forEach((entry, oldKey) => {
      entry.controller.abort();
      if (entry.url) URL.revokeObjectURL(entry.url);
      speechCacheRef.current.delete(oldKey);
    });

    const controller = new AbortController();
    const entry = { controller, key, url: '', promise: null };
    entry.promise = synthesizeSpeech(text, Number(voiceId), controller.signal)
      .then((url) => {
        entry.url = url;
        if (speechCacheRef.current.get(key) !== entry) {
          URL.revokeObjectURL(url);
        }
        return url;
      })
      .catch((speechError) => {
        if (speechCacheRef.current.get(key) === entry) {
          speechCacheRef.current.delete(key);
        }
        throw speechError;
      });
    speechCacheRef.current.set(key, entry);
    return entry;
  }

  function primeAudioPlayback() {
    if (playbackUnlockRef.current) return;

    const bytes = new Uint8Array(46);
    const view = new DataView(bytes.buffer);
    const writeText = (offset, text) => {
      Array.from(text).forEach((character, index) => {
        bytes[offset + index] = character.charCodeAt(0);
      });
    };
    writeText(0, 'RIFF');
    view.setUint32(4, 38, true);
    writeText(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true);
    view.setUint32(28, 16000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeText(36, 'data');
    view.setUint32(40, 2, true);
    view.setInt16(44, 0, true);

    const silentUrl = URL.createObjectURL(
      new Blob([bytes], { type: 'audio/wav' }),
    );
    const audio = new Audio(silentUrl);
    audio.volume = 0;
    playbackUnlockRef.current = { audio, silentUrl };
    audio.play().catch(() => {
      if (playbackUnlockRef.current?.audio !== audio) return;
      playbackUnlockRef.current = null;
      URL.revokeObjectURL(silentUrl);
      setError('Trình duyệt chưa cho phép tự phát âm thanh. Hãy bấm nút Nghe.');
    });
  }

  function stopSpeech(updateUI = true) {
    speechRequestRef.current += 1;
    speechAbortRef.current?.abort();
    speechAbortRef.current = null;

    const audio = audioRef.current;
    audioRef.current = null;
    if (audio) {
      const audioUrl = audio.src;
      audio.onended = null;
      audio.onerror = null;
      audio.ontimeupdate = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (audioUrl.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
    }

    if (updateUI) setSpeechHighlight(null);
  }

  useEffect(() => {
    const messageList = messageListRef.current;
    if (messageList) {
      messageList.scrollTo({
        top: messageList.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [messages, busy]);

  useEffect(() => {
    if (!restoreConversationId || !accessToken) return undefined;
    let active = true;

    getConversation(accessToken, restoreConversationId)
      .then((saved) => {
        if (!active) return;
        setConversation(saved);
        setMessages(saved.messages || []);
        setSessionRestored(true);
      })
      .catch((restoreError) => {
        if (!active) return;
        setError(getUserFacingAIError(restoreError));
        setSessionRestored(true);
      });

    return () => {
      active = false;
    };
  }, [accessToken, restoreConversationId]);

  useEffect(() => {
    if (!sessionRestored) return;

    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set('tab', 'ai');
      next.set(AI_SCREEN_PARAM, screen);
      if (conversation?.id) {
        next.set(AI_CONVERSATION_PARAM, conversation.id);
      } else {
        next.delete(AI_CONVERSATION_PARAM);
      }
      if (history.length) {
        next.set(AI_HISTORY_PARAM, history.join(','));
      } else {
        next.delete(AI_HISTORY_PARAM);
      }
      return next;
    }, { replace: true });
  }, [conversation?.id, history, screen, sessionRestored, setSearchParams]);

  useEffect(() => {
    if (screen !== screens.history || !accessToken) return undefined;
    let active = true;

    listConversations(accessToken, {
      limit: HISTORY_PAGE_SIZE,
      offset: 0,
    })
      .then((result) => {
        if (!active) return;
        setSavedConversations(result.items);
        setHistoryOffset(result.items.length);
        setHistoryHasMore(result.items.length === HISTORY_PAGE_SIZE);
      })
      .catch((requestError) => {
        if (active) setError(getUserFacingAIError(requestError));
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, historyReloadKey, screen]);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return undefined;
    const loadBrowserVoices = () => {
      setBrowserVoices(
        window.speechSynthesis.getVoices()
          .filter((voice) => voice.lang?.toLowerCase().startsWith('zh')),
      );
    };
    loadBrowserVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadBrowserVoices);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', loadBrowserVoices);
  }, []);

  useEffect(() => {
    if (!accessToken) return undefined;
    let active = true;
    warmupAIModel(accessToken)
      .then(() => {
        if (active) setTextModelReady(true);
      })
      .catch((warmupError) => {
        if (active) setError(getUserFacingAIError(warmupError));
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  useEffect(() => {
    let active = true;
    listTTSVoices()
      .then((result) => {
        if (active) {
          setTTSVoices(result.items);
          setTTSVoicesLoaded(true);
        }
      })
      .catch((voiceError) => {
        if (active) {
          setTTSVoicesLoaded(true);
          setError(getUserFacingAIError(voiceError));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!accessToken) return undefined;
    let active = true;
    getAIUserPreferences(accessToken)
      .then(async (preferences) => {
        if (active) {
          setAddressPreferences({
            assistant_pronoun: preferences.assistant_pronoun,
            user_pronoun: preferences.user_pronoun,
          });
        }
        const normalizedName = studentName.trim();
        if (normalizedName && preferences.display_name !== normalizedName) {
          const updated = await updateAIUserPreferences(accessToken, {
            display_name: normalizedName,
          });
          if (active) {
            setAddressPreferences({
              assistant_pronoun: updated.assistant_pronoun,
              user_pronoun: updated.user_pronoun,
            });
          }
        }
      })
      .catch((preferencesError) => {
        if (active) setError(getUserFacingAIError(preferencesError));
      });
    return () => {
      active = false;
    };
  }, [accessToken, studentName]);

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.stop();
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    stopSpeech(false);
    const unlockedPlayback = playbackUnlockRef.current;
    if (unlockedPlayback) {
      unlockedPlayback.audio.pause();
      unlockedPlayback.audio.removeAttribute('src');
      unlockedPlayback.audio.load();
      URL.revokeObjectURL(unlockedPlayback.silentUrl);
      playbackUnlockRef.current = null;
    }
    speechCacheRef.current.forEach((entry) => {
      entry.controller.abort();
      if (entry.url) URL.revokeObjectURL(entry.url);
    });
    speechCacheRef.current.clear();
  }, []);

  function navigate(nextScreen) {
    setHistory((previous) => [...previous, screen]);
    setScreen(nextScreen);
  }

  function goBack() {
    const previousScreen = history[history.length - 1];
    if (!previousScreen) {
      navigateRoute('/user');
      return;
    }

    setScreen(previousScreen);
    setHistory((previous) => previous.slice(0, -1));
  }

  function resetActiveConversation() {
    cancelAutoSpeech();
    setStartConfirmationOpen(false);
    setConversation(null);
    setMessages([]);
    setError('');
  }

  function openConversationHistory() {
    setError('');
    setHistoryLoading(true);
    setSavedConversations([]);
    setHistoryOffset(0);
    setHistoryHasMore(false);
    setHistoryReloadKey((previous) => previous + 1);
    navigate(screens.history);
  }

  async function loadMoreConversations() {
    if (historyLoading || !historyHasMore) return;
    setHistoryLoading(true);
    setError('');
    try {
      const result = await listConversations(accessToken, {
        limit: HISTORY_PAGE_SIZE,
        offset: historyOffset,
      });
      setSavedConversations((previous) => [...previous, ...result.items]);
      setHistoryOffset((previous) => previous + result.items.length);
      setHistoryHasMore(result.items.length === HISTORY_PAGE_SIZE);
    } catch (requestError) {
      setError(getUserFacingAIError(requestError));
    } finally {
      setHistoryLoading(false);
    }
  }

  async function openSavedConversation(conversationId) {
    setHistoryLoading(true);
    setError('');
    try {
      const saved = await getConversation(accessToken, conversationId);
      setConversation(saved);
      setMessages(saved.messages || []);
      setHistory((previous) => [...previous, screens.history]);
      setScreen(saved.mode === 'random' ? screens.randomTalk : screens.conversation);
    } catch (requestError) {
      setError(getUserFacingAIError(requestError));
    } finally {
      setHistoryLoading(false);
    }
  }

  async function openRandomConversation() {
    setBusy(true);
    setError('');
    resetActiveConversation();
    try {
      const created = await createConversation({
        mode: 'random',
        title: 'Hội thoại ngẫu nhiên',
        displayName: studentName,
      }, accessToken);
      setConversation(created);
      setMessages([]);
      navigate(screens.randomTalk);
    } catch (requestError) {
      setError(getUserFacingAIError(requestError));
    } finally {
      setBusy(false);
    }
  }

  function toggleVietnameseVisibility() {
    const nextVisibility = !showVietnamese;
    try {
      window.localStorage.setItem('aiShowVietnamese', String(nextVisibility));
      setShowVietnamese(nextVisibility);
    } catch {
      setError('Không thể lưu lựa chọn hiển thị tiếng Việt trong trình duyệt này.');
    }
  }

  function togglePinyinVisibility() {
    const nextVisibility = !showPinyin;
    try {
      window.localStorage.setItem('aiShowPinyin', String(nextVisibility));
      setShowPinyin(nextVisibility);
    } catch {
      setError('Không thể lưu lựa chọn hiển thị pinyin trong trình duyệt này.');
    }
  }

  function toggleStructureVisibility() {
    const nextVisibility = !showStructure;
    try {
      window.localStorage.setItem('aiShowStructure', String(nextVisibility));
      setShowStructure(nextVisibility);
    } catch {
      setError('Không thể lưu lựa chọn hiển thị cấu trúc câu trong trình duyệt này.');
    }
  }

  function updateReadingSpeed(event) {
    const nextSpeed = Number(event.target.value);
    if (!READING_SPEED_OPTIONS.some((option) => option.value === nextSpeed)) {
      setError('Tốc độ đọc không hợp lệ.');
      return;
    }

    setReadingSpeed(nextSpeed);
    if (audioRef.current) audioRef.current.playbackRate = nextSpeed;
    try {
      window.localStorage.setItem('aiReadingSpeed', String(nextSpeed));
      setError('');
    } catch {
      setError('Không thể lưu tốc độ đọc trong trình duyệt này.');
    }
  }

  async function openTopicConversation(scenario) {
    setBusy(true);
    setError('');
    resetActiveConversation();
    try {
      const created = await createConversation({
        mode: 'topic',
        scenario: scenario.id,
        title: scenario.title,
        displayName: studentName,
      }, accessToken);
      setConversation(created);
      navigate(screens.story);
    } catch (requestError) {
      setError(getUserFacingAIError(requestError));
    } finally {
      setBusy(false);
    }
  }

  function requestConversationStart() {
    if (!conversation || busy) return;
    setError('');
    setStartConfirmationOpen(true);
  }

  function cancelConversationStart() {
    setStartConfirmationOpen(false);
  }

  async function confirmConversationStart() {
    if (!conversation || busy) return;
    const shouldNavigateToConversation = screen === screens.story;
    setStartConfirmationOpen(false);
    setPendingAutoSpeech(null);
    primeAudioPlayback();
    setBusy(true);
    setError('');
    try {
      const opening = await startConversation(conversation.id, accessToken);
      setMessages([opening]);
      setPendingAutoSpeech(opening);
      if (shouldNavigateToConversation) navigate(screens.conversation);
    } catch (requestError) {
      setError(getUserFacingAIError(requestError));
    } finally {
      setBusy(false);
    }
  }

  function retryRandomOpening() {
    requestConversationStart();
  }

  async function refreshAddressPreferencesAfterMessage(message) {
    if (message?.task_type !== 'address_preference_updated') return;
    try {
      const preferences = await getAIUserPreferences(accessToken);
      setSettingsSaved(false);
      setAddressPreferences({
        assistant_pronoun: preferences.assistant_pronoun,
        user_pronoun: preferences.user_pronoun,
      });
    } catch (preferencesError) {
      setError(getUserFacingAIError(preferencesError));
    }
  }

  async function runStreamedTurn({ pendingUserId = null, startStreaming }) {
    pendingSequenceRef.current += 1;
    const draftId = `streaming-${pendingSequenceRef.current}`;
    setMessages((previous) => [
      ...previous,
      { id: draftId, role: 'assistant', content: '' },
    ]);
    let accumulated = '';
    let firstLineSpeechStarted = false;
    const showSuggestion = (suggestion) => {
      if (!pendingUserId) return;
      setMessages((previous) => previous.map(
        (message) => (message.id === pendingUserId
          ? { ...message, metadata: { ...(message.metadata || {}), suggestion } }
          : message),
      ));
    };
    try {
      const done = await startStreaming({ onSuggestion: showSuggestion, onDelta: (text) => {
        accumulated += text;
        setMessages((previous) => previous.map(
          (message) => (message.id === draftId
            ? { ...message, content: accumulated }
            : message),
        ));
        if (!firstLineSpeechStarted && accumulated.includes('\n')) {
          firstLineSpeechStarted = true;
          const firstLine = accumulated.split('\n')[0];
          if (selectedVoiceId && !useBrowserVoice) {
            // Bắt đầu tổng hợp giọng khi câu chữ Hán đầu tiên đã đủ: âm thanh
            // sẵn sàng gần như cùng lúc mô hình sinh xong các dòng còn lại.
            getPreparedSpeechEntry(firstLine, selectedVoiceId)?.promise.catch(() => {});
          }
        }
      } });
      const assistantMessage = done.assistant_message;
      setMessages((previous) => {
        const withoutDraft = previous.filter((message) => message.id !== draftId);
        const base = pendingUserId
          ? withoutDraft.filter((message) => message.id !== pendingUserId)
          : withoutDraft;
        return [...base, done.user_message, assistantMessage];
      });
      setPendingAutoSpeech(assistantMessage);
      await refreshAddressPreferencesAfterMessage(assistantMessage);
      return done;
    } catch (streamError) {
      setMessages((previous) => previous.filter((message) => message.id !== draftId));
      throw streamError;
    }
  }

  async function submitTurn(conversationId, content) {
    cancelAutoSpeech();
    primeAudioPlayback();
    pendingSequenceRef.current += 1;
    const pendingId = `pending-${pendingSequenceRef.current}`;
    setBusy(true);
    setError('');
    setMessages((previous) => [
      ...previous,
      { id: pendingId, role: 'user', content },
    ]);

    try {
      await runStreamedTurn({
        pendingUserId: pendingId,
        startStreaming: (handlers) => sendConversationTurnStream(
          conversationId,
          content,
          accessToken,
          handlers,
        ),
      });
      return true;
    } catch (requestError) {
      setMessages((previous) => previous.filter(
        (message) => message.id !== pendingId,
      ));
      setDraft(content);
      setError(getUserFacingAIError(requestError));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function startFreeChat(content) {
    setBusy(true);
    setError('');
    resetActiveConversation();
    try {
      const created = await createConversation({
        mode: 'chat',
        title: content.slice(0, 80),
        displayName: studentName,
      }, accessToken);
      setConversation(created);
      setDraft('');
      navigate(screens.conversation);
      await submitTurn(created.id, content);
    } catch (requestError) {
      setDraft(content);
      setError(getUserFacingAIError(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;

    // Điện thoại: ô nhập sắp bị khoá trong lúc chờ AI → đóng bàn phím và cho giao diện
    // lấp đầy lại màn hình (không để khoảng trống của bàn phím).
    dismissComposerKeyboard();
    primeAudioPlayback();

    if (conversation) {
      setDraft('');
      await submitTurn(conversation.id, content);
      return;
    }
    await startFreeChat(content);
  }

  async function uploadRecording(audio) {
    if (!conversation) {
      setError('Hãy bắt đầu một hội thoại trước khi ghi âm.');
      return;
    }
    setBusy(true);
    setError('');
    setVoiceUploadProgress({
      loaded: 0,
      total: audio.size,
      percent: audio.size ? 0 : null,
      etaSeconds: null,
    });
    setVoiceUploadComplete(false);
    try {
      await runStreamedTurn({
        startStreaming: (handlers) => sendVoiceTurnStream(
          conversation.id,
          audio,
          accessToken,
          handlers,
        ),
      });
    } catch (requestError) {
      setError(getUserFacingAIError(requestError));
    } finally {
      setVoiceUploadProgress(null);
      setVoiceUploadComplete(false);
      setBusy(false);
    }
  }

  async function startRecording() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Trình duyệt này không hỗ trợ ghi âm.');
      return;
    }

    primeAudioPlayback();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const options = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? { mimeType: 'audio/webm;codecs=opus' }
        : undefined;
      const recorder = new MediaRecorder(stream, options);
      const chunks = [];
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        setError('Không thể ghi âm. Hãy kiểm tra micro và thử lại.');
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        const audio = new Blob(chunks, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (!audio.size) {
          setError('Bản ghi âm trống. Hãy nói lại và thử lần nữa.');
          return;
        }
        void uploadRecording(audio);
      };
      recorder.start();
      setRecording(true);
    } catch (recordingError) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setError(
        recordingError.name === 'NotAllowedError'
          ? 'Bạn cần cho phép truy cập micro để luyện nói.'
          : 'Không thể khởi động micro. Hãy kiểm tra thiết bị và thử lại.',
      );
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  }

  function speakWithBrowserVoice(
    content,
    messageId = null,
    highlightTokens = null,
    highlightedWordIndex = 0,
  ) {
    if (!('speechSynthesis' in window)) {
      setError('Trình duyệt không hỗ trợ đọc giọng nói.');
      return;
    }
    const text = getChineseSpeechText(content);
    if (!text) return;
    stopSpeech();
    const requestId = speechRequestRef.current;
    const tokens = highlightTokens || getChineseWordTokens(text);
    if (messageId !== null && tokens.length) {
      setSpeechHighlight({ messageId, tokens, wordIndex: highlightedWordIndex });
    }
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = browserVoices.find(
      (item) => item.voiceURI === voiceSettings.profiles[voiceSettings.activeProfile].browserVoiceURI,
    ) || browserVoices.find((item) => /xiaoxiao|yunyang|yunjian|xiaoyi/i.test(item.name))
      || browserVoices[0];
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = 'zh-CN';
    }
    utterance.rate = readingSpeed;
    utterance.pitch = 1;
    utterance.onboundary = (event) => {
      if (requestId !== speechRequestRef.current || !tokens.length
        || typeof event.charIndex !== 'number') return;
      const wordIndex = tokens.findIndex(
        (token) => event.charIndex >= token.start && event.charIndex < token.end,
      );
      if (wordIndex >= 0) {
        setSpeechHighlight((current) => (current?.messageId === messageId && current.wordIndex !== wordIndex
          ? { ...current, wordIndex }
          : current));
      }
    };
    utterance.onend = () => {
      if (requestId === speechRequestRef.current) setSpeechHighlight(null);
    };
    utterance.onerror = (event) => {
      if (requestId !== speechRequestRef.current
        || event.error === 'interrupted' || event.error === 'canceled') return;
      setSpeechHighlight(null);
      setError('Không thể phát giọng trình duyệt. Hãy thử lại.');
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setError('');
  }

  async function speakChinese(
    content,
    messageId = null,
    highlightTokens = null,
    highlightedWordIndex = 0,
  ) {
    const profile = voiceSettings.activeProfile;
    if (voiceSettings.profiles[profile].voiceSource === 'browser') {
      speakWithBrowserVoice(content, messageId, highlightTokens, highlightedWordIndex);
      return;
    }
    if (!selectedVoiceId) {
      setError(
        profile === 'male'
          ? 'Chưa có giọng TTS tiếng Trung nam được admin kích hoạt.'
          : 'Chưa có giọng TTS tiếng Trung nữ được admin kích hoạt.',
      );
      return;
    }

    const text = getChineseSpeechText(content);
    if (!text) return;

    setError('');
    if (!playbackUnlockRef.current) primeAudioPlayback();
    stopSpeech();
    const requestId = speechRequestRef.current;
    const entry = getPreparedSpeechEntry(content, selectedVoiceId);
    if (!entry) return;
    const tokens = getChineseWordTokens(text);
    const displayedTokens = highlightTokens || tokens;
    speechAbortRef.current = entry.controller;
    let audioUrl = '';
    let audio = null;
    let releaseAudio = () => {};
    if (messageId !== null && tokens.length) {
      setSpeechHighlight({
        messageId,
        tokens: displayedTokens,
        wordIndex: highlightedWordIndex,
      });
    }

    try {
      audioUrl = await entry.promise;
      if (speechCacheRef.current.get(entry.key) === entry) {
        speechCacheRef.current.delete(entry.key);
      }
      if (requestId !== speechRequestRef.current) {
        URL.revokeObjectURL(audioUrl);
        return;
      }

      const unlockedPlayback = playbackUnlockRef.current;
      if (unlockedPlayback) {
        playbackUnlockRef.current = null;
        audio = unlockedPlayback.audio;
        audio.pause();
        audio.currentTime = 0;
        audio.volume = 1;
        audio.src = audioUrl;
        audio.load();
        URL.revokeObjectURL(unlockedPlayback.silentUrl);
      } else {
        audio = new Audio(audioUrl);
      }
      audioRef.current = audio;
      audio.playbackRate = readingSpeed;
      let released = false;
      releaseAudio = () => {
        if (released) return;
        released = true;
        if (audioRef.current === audio) {
          audioRef.current = null;
          if (requestId === speechRequestRef.current) setSpeechHighlight(null);
        }
        URL.revokeObjectURL(audioUrl);
      };
      audio.onended = releaseAudio;
      audio.onerror = () => {
        if (requestId !== speechRequestRef.current) return;
        releaseAudio();
        setError('Không thể phát giọng đọc. Hãy thử lại hoặc liên hệ quản trị viên nếu lỗi vẫn tiếp diễn.');
      };
      audio.ontimeupdate = () => {
        if (
          requestId !== speechRequestRef.current
          || audioRef.current !== audio
          || !tokens.length
          || !Number.isFinite(audio.duration)
          || audio.duration <= 0
          || messageId === null
          || highlightTokens
        ) return;

        const wordIndex = findSpeakingWordIndex(tokens, audio.currentTime / audio.duration);
        setSpeechHighlight((current) => (
          current?.messageId === messageId && current.wordIndex !== wordIndex
            ? { ...current, wordIndex }
            : current
        ));
      };
      try {
        await audio.play();
      } catch (playError) {
        if (playError?.name !== 'NotAllowedError') throw playError;
        // Phần tử audio mở khóa từ bước trước có thể bị trình duyệt từ chối
        // phát lại: thử bằng một Audio mới tạo trực tiếp từ cú bấm này.
        const retryAudio = new Audio(audioUrl);
        retryAudio.playbackRate = readingSpeed;
        retryAudio.onended = audio.onended;
        retryAudio.onerror = audio.onerror;
        retryAudio.ontimeupdate = audio.ontimeupdate;
        audio = retryAudio;
        audioRef.current = retryAudio;
        await retryAudio.play();
      }
      setError('');
    } catch (speechError) {
      if (requestId !== speechRequestRef.current) return;
      releaseAudio();
      if (!audio && audioUrl) URL.revokeObjectURL(audioUrl);
      setSpeechHighlight(null);
      if (speechError.name === 'AbortError') return;
      setError(getUserFacingAIError(speechError));
    } finally {
      if (speechAbortRef.current === entry.controller) {
        speechAbortRef.current = null;
      }
    }
  }

  useEffect(() => {
    speakChineseRef.current = speakChinese;
  });

  function selectVoiceProfile(profile) {
    setSettingsSaved(false);
    setVoiceSettings((previous) => ({ ...previous, activeProfile: profile }));
  }

  function updateActiveVoiceProfile(field, value) {
    setSettingsSaved(false);
    setVoiceSettings((previous) => ({
      ...previous,
      profiles: {
        ...previous.profiles,
        [previous.activeProfile]: {
          ...previous.profiles[previous.activeProfile],
          [field]: value,
        },
      },
    }));
  }

  async function saveVoiceSettings(event) {
    event.preventDefault();
    const nextSettings = {
      ...voiceSettings,
      profiles: {
        male: {
          ...voiceSettings.profiles.male,
          name: voiceSettings.profiles.male.name.trim()
            || defaultVoiceProfiles.male.name,
          ttsVoiceId: voiceSettings.activeProfile === 'male'
            ? selectedVoiceId
            : voiceSettings.profiles.male.ttsVoiceId,
        },
        female: {
          ...voiceSettings.profiles.female,
          name: voiceSettings.profiles.female.name.trim()
            || defaultVoiceProfiles.female.name,
          ttsVoiceId: voiceSettings.activeProfile === 'female'
            ? selectedVoiceId
            : voiceSettings.profiles.female.ttsVoiceId,
        },
      },
    };

    let savedPreferences;
    try {
      savedPreferences = await updateAIUserPreferences(accessToken, {
        display_name: studentName.trim(),
        ...addressPreferences,
      });
    } catch (saveError) {
      setSettingsSaved(false);
      setError(getUserFacingAIError(saveError));
      return;
    }

    setAddressPreferences({
      assistant_pronoun: savedPreferences.assistant_pronoun,
      user_pronoun: savedPreferences.user_pronoun,
    });
    try {
      window.localStorage.setItem('aiVoiceSettings', JSON.stringify(nextSettings));
      setVoiceSettings(nextSettings);
      setSettingsSaved(true);
      setError('');
    } catch {
      setSettingsSaved(false);
      setError('Không thể lưu cài đặt giọng AI trong trình duyệt này.');
    }
  }

  const isConversation = screen === screens.randomTalk
    || screen === screens.conversation;
  const showStudentHeader = screen !== screens.chooseMode
    && screen !== screens.chooseScenario;
  const showConversationAction = showStudentHeader && screen !== screens.settings;
  const activeScenario = findScenario(conversation?.scenario);
  useEffect(() => {
    if (!textModelReady || !ttsVoicesLoaded || !accessToken) return undefined;
    const controller = new AbortController();
    let active = true;

    async function preloadSpeechAssets() {
      // Nạp TTS và ASR song song thay vì tuần tự: thời gian chờ bằng
      // max(TTS, ASR) thay vì tổng hai thời gian nạp model.
      const tasks = [];
      if (selectedVoiceId && !useBrowserVoice) {
        tasks.push(
          synthesizeSpeech('你好。', Number(selectedVoiceId), controller.signal)
            .then((audioUrl) => URL.revokeObjectURL(audioUrl)),
        );
      }
      if (!asrWarmupRef.current) {
        asrWarmupRef.current = warmupSpeechRecognition(accessToken);
      }
      tasks.push(
        asrWarmupRef.current.catch((preloadError) => {
          asrWarmupRef.current = null;
          throw preloadError;
        }),
      );
      const results = await Promise.allSettled(tasks);
      if (!active) return;
      const failed = results.find(
        (result) => result.status === 'rejected' && result.reason?.name !== 'AbortError',
      );
      if (failed) setError(getUserFacingAIError(failed.reason));
    }

    void preloadSpeechAssets();

    return () => {
      active = false;
      controller.abort();
    };
  }, [accessToken, selectedVoiceId, textModelReady, ttsVoicesLoaded, useBrowserVoice]);

  // Tải trước âm thanh câu mở đầu khi người học đang ở màn hình tình huống,
  // trước khi họ xác nhận bắt đầu: bấm bắt đầu là phát ngay, không chờ tổng hợp giọng.
  useEffect(() => {
    if (screen !== screens.story || !conversation?.scenario || !selectedVoiceId || useBrowserVoice) {
      return undefined;
    }
    const scenario = findScenario(conversation.scenario);
    const entry = scenario?.openingChinese
      ? getPreparedSpeechEntry(scenario.openingChinese, selectedVoiceId)
      : null;
    if (!entry) return undefined;
    entry.promise.catch(() => {});
    return undefined;
  }, [screen, conversation?.id, conversation?.scenario, selectedVoiceId, useBrowserVoice]);

  useEffect(() => {
    if (!selectedVoiceId || useBrowserVoice) return undefined;
    const latestAssistantMessage = [...messages]
      .reverse()
      .find((message) => message.role === 'assistant');
    if (!latestAssistantMessage) return undefined;

    const entry = getPreparedSpeechEntry(
      latestAssistantMessage.content,
      selectedVoiceId,
    );
    if (!entry) return undefined;
    let active = true;
    entry.promise.catch((preloadError) => {
      if (active && preloadError.name !== 'AbortError') {
        setError(getUserFacingAIError(preloadError));
      }
    });
    return () => {
      active = false;
    };
  }, [messages, selectedVoiceId, useBrowserVoice]);

  useEffect(() => {
    if (!pendingAutoSpeech) return undefined;
    if (!selectedVoiceId && !useBrowserVoice) return undefined;

    const requestId = ++autoSpeechRequestRef.current;
    const entry = useBrowserVoice
      ? { promise: Promise.resolve('') }
      : getPreparedSpeechEntry(pendingAutoSpeech.content, selectedVoiceId);
    if (!entry) return undefined;

    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        await entry.promise;
        if (!active || requestId !== autoSpeechRequestRef.current) return;
        setPendingAutoSpeech(null);
        void speakChineseRef.current?.(
          pendingAutoSpeech.content,
          pendingAutoSpeech.id,
        );
      } catch (preloadError) {
        if (!active || requestId !== autoSpeechRequestRef.current) return;
        setPendingAutoSpeech(null);
        if (preloadError.name !== 'AbortError') {
          setError(getUserFacingAIError(preloadError));
        }
      }
    }, 1000);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [pendingAutoSpeech, selectedVoiceId, useBrowserVoice]);

  const voicePlaybackError = !useBrowserVoice
    && pendingAutoSpeech
    && ttsVoicesLoaded
    && !selectedVoiceId
    ? voiceSettings.activeProfile === 'male'
      ? 'Chưa có giọng TTS tiếng Trung nam được admin kích hoạt.'
      : 'Chưa có giọng TTS tiếng Trung nữ được admin kích hoạt.'
    : '';
  const visibleError = error || voicePlaybackError;
  const isRestoringConversation = Boolean(restoreConversationId)
    && !sessionRestored;
  const currentExpression = getConversationExpression(messages, {
    busy: busy || isRestoringConversation,
    recording,
    speaking: Boolean(speechHighlight),
  });
  const currentExpressionImage = getExpressionImage(currentExpression);

  function renderComposer(placeholder) {
    return (
      <Composer
        draft={draft}
        setDraft={setDraft}
        onSubmit={handleSubmit}
        onMode={() => navigate(screens.chooseMode)}
        onRecord={recording ? stopRecording : startRecording}
        recording={recording}
        showVoice={Boolean(conversation)}
        disabled={busy || isRestoringConversation}
        placeholder={placeholder}
        chatbotName={chatbotName}
        transferProgress={voiceUploadProgress}
        transferProcessing={voiceUploadComplete}
      />
    );
  }

  function renderMessages() {
    return (
      <div className="ai-message-list" ref={messageListRef} aria-live="polite">
        {isRestoringConversation && (
          <p className="ai-thinking" role="status">Đang khôi phục hội thoại...</p>
        )}
        {messages.map((message) => {
          const isAssistant = message.role === 'assistant';
          const assistantContent = isAssistant
            ? parseAssistantContent(message.content)
            : null;
          const isHighlightedMessage = speechHighlight?.messageId === message.id;
          const hasVisibleAssistantContent = Boolean(
            assistantContent?.chinese
            || (showPinyin && assistantContent?.pinyin)
            || (showVietnamese && assistantContent?.vietnamese),
          );
          const isLatestAssistantMessage = isAssistant
            && message.id === [...messages].reverse().find((item) => item.role === 'assistant')?.id;
          const replyBadge = isAssistant ? getReplyBadge(message) : null;
          const structure = showStructure ? message.metadata?.structure : null;

          return (
            <div
              className={`ai-message ${isAssistant ? 'ai-assistant-message' : 'ai-user-message'}`}
              key={message.id}
            >
              <span
                className={isAssistant ? 'ai-assistant-avatar' : 'ai-user-avatar'}
                aria-hidden="true"
              >
                {isAssistant ? (
                  <img
                    src={`/characters/expressions/${character}-${currentExpressionImage}.jpg`}
                    alt=""
                  />
                ) : (
                  <>
                    <span>{studentName.trim().charAt(0).toUpperCase() || 'U'}</span>
                    {studentAvatarUrl && (
                      <img
                        src={studentAvatarUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={(event) => {
                          event.currentTarget.hidden = true;
                        }}
                      />
                    )}
                  </>
                )}
              </span>
              <div className="ai-message-content">
                {isAssistant && (
                  <strong className="ai-message-speaker">{chatbotName}</strong>
                )}
                {isAssistant ? (
                  <p className="ai-assistant-transcript">
                    {!hasVisibleAssistantContent && (
                      <span className="ai-translation-line">{message.content}</span>
                    )}
                    {assistantContent.chinese && (
                      <span
                        className="ai-translation-line ai-chinese-line"
                        lang="zh-Hans"
                      >
                        {renderHighlightedChinese(
                          assistantContent.chinese,
                          isHighlightedMessage ? speechHighlight : null,
                          (index, token) => {
                            cancelAutoSpeech();
                            void speakChinese(
                              token.text,
                              message.id,
                              getChineseWordTokens(assistantContent.chinese),
                              index,
                            );
                          },
                        )}
                      </span>
                    )}
                    {showPinyin && assistantContent.pinyin && (
                      <span className="ai-translation-line ai-pinyin-line">
                        Pinyin: {assistantContent.pinyin}
                      </span>
                    )}
                    {showVietnamese && assistantContent.vietnamese && (
                      <span className="ai-translation-line ai-vietnamese-line">
                        Tiếng Việt: {assistantContent.vietnamese}
                      </span>
                    )}
                  </p>
                ) : (
                  <p>{message.content}</p>
                )}
                {!isAssistant && message.metadata?.suggestion?.zh && (
                  <div
                    className={`ai-suggestion is-${message.metadata.suggestion.source === 'dataset' ? 'verified' : 'auto'}`}
                  >
                    <span className="ai-suggestion-label">
                      {message.metadata.suggestion.source === 'dataset'
                        ? 'Bạn có thể nói'
                        : 'AI gợi ý cách nói (dịch tự động, có thể chưa chuẩn)'}
                    </span>
                    <button
                      type="button"
                      className="ai-suggestion-chinese"
                      lang="zh-Hans"
                      onClick={() => {
                        cancelAutoSpeech();
                        void speakChinese(message.metadata.suggestion.zh, `${message.id}-suggestion`);
                      }}
                      aria-label={`Nghe câu gợi ý: ${message.metadata.suggestion.zh}`}
                    >
                      <Volume2 aria-hidden="true" size={14} strokeWidth={1.75} />
                      <span>{message.metadata.suggestion.zh}</span>
                    </button>
                    {showPinyin && message.metadata.suggestion.pinyin && (
                      <span className="ai-suggestion-pinyin">{message.metadata.suggestion.pinyin}</span>
                    )}
                    {showVietnamese
                      && message.metadata.suggestion.source === 'dataset'
                      && message.metadata.suggestion.vi
                      && message.metadata.suggestion.vi.trim() !== message.content.trim() && (
                      <span className="ai-suggestion-vi">{message.metadata.suggestion.vi}</span>
                    )}
                  </div>
                )}
                {structure && (
                  <SentenceStructure structure={structure} showPinyin={showPinyin} />
                )}
                {replyBadge && (
                  <span
                    className={`ai-confidence ai-confidence-${replyBadge.kind}`}
                    title={replyBadge.help}
                    aria-label={`${replyBadge.label}. ${replyBadge.help}`}
                  >
                    {replyBadge.kind === 'template' || replyBadge.kind === 'moderation'
                      ? <BookCheck aria-hidden="true" />
                      : <Gauge aria-hidden="true" />}
                    <span>{replyBadge.label}</span>
                  </span>
                )}
                {isAssistant
                  && Array.isArray(message.citations)
                  && message.citations.length > 0 && (
                    <div className="ai-citations">
                      <strong>Nguồn tham khảo:</strong>
                      {message.citations.map((citation, index) => (
                        citation.source_uri ? (
                          <a
                            key={`${citation.document_id}-${citation.chunk_no}`}
                            href={citation.source_uri}
                            target="_blank"
                            rel="noreferrer"
                          >
                            [{index + 1}] {citation.source_name}
                          </a>
                        ) : (
                          <span key={`${citation.document_id}-${citation.chunk_no}`}>
                            [{index + 1}] {citation.source_name}
                          </span>
                        )
                      ))}
                    </div>
                  )}
                {isAssistant && (
                  <div className="ai-speech-controls">
                    {isLatestAssistantMessage && (
                    <label className="ai-reading-speed-control">
                      <span>Tốc độ đọc</span>
                      <select
                        aria-label="Tốc độ đọc tiếng Trung"
                        value={readingSpeed}
                        onChange={updateReadingSpeed}
                      >
                        {READING_SPEED_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    )}
                    <button
                      type="button"
                      className="ai-speak-button"
                      onClick={() => {
                        if (isHighlightedMessage) {
                          cancelAutoSpeech();
                          stopSpeech();
                          return;
                        }
                        cancelAutoSpeech();
                        void speakChinese(message.content, message.id);
                      }}
                      aria-label={isHighlightedMessage
                        ? 'Dừng đọc câu trả lời'
                        : 'Nghe câu trả lời bằng tiếng Trung'}
                    >
                      <Volume2 aria-hidden="true" size={16} strokeWidth={1.5} />
                      <span>{isHighlightedMessage ? 'Dừng' : 'Nghe cả câu'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {busy && (
          <p className="ai-thinking" role="status">AI đang xử lý...</p>
        )}
      </div>
    );
  }

  function renderConversationHistory() {
    return (
      <section className="ai-stage">
        <div className="ai-panel ai-history-panel">
          <div className="ai-history-heading">
            <h1>Lịch sử trò chuyện</h1>
            <p>Chỉ bạn mới xem được các cuộc hội thoại trong tài khoản này.</p>
          </div>
          {historyLoading ? (
            <p className="ai-thinking" role="status">Đang tải lịch sử...</p>
          ) : savedConversations.length ? (
            <div className="ai-history-list">
              {savedConversations.map((item) => {
                const scenario = findScenario(item.scenario);
                const messageCount = Number(item.message_count) || 0;
                const updatedAt = new Date(item.updated_at || item.created_at);
                const dateLabel = Number.isNaN(updatedAt.getTime())
                  ? ''
                  : updatedAt.toLocaleString('vi-VN');
                return (
                  <button
                    type="button"
                    className="ai-history-item"
                    key={item.id}
                    onClick={() => openSavedConversation(item.id)}
                    disabled={historyLoading}
                  >
                    <span className="ai-history-item-main">
                      <strong>{item.title || 'Hội thoại'}</strong>
                      <span>
                        {item.mode === 'random'
                          ? 'Hội thoại ngẫu nhiên'
                          : scenario?.title || 'Hội thoại'}
                        {' · '}
                        {messageCount} tin nhắn
                      </span>
                    </span>
                    <time dateTime={item.updated_at || item.created_at}>
                      {dateLabel}
                    </time>
                  </button>
                );
              })}
            </div>
          ) : null}
          {!historyLoading && historyHasMore && (
            <button
              type="button"
              className="ai-history-more"
              onClick={loadMoreConversations}
            >
              Tải thêm lịch sử
            </button>
          )}
          {!historyLoading && !savedConversations.length && (
            <p className="ai-history-empty">
              Chưa có hội thoại nào được lưu trong tài khoản này.
            </p>
          )}
        </div>
      </section>
    );
  }

  return (
    <main className="ai-experience" aria-label="HanMate AI học tập">
      <header className="ai-topbar">
        <div className="ai-topbar-inner">
          <button type="button" className="ai-back-button" onClick={goBack}>
            <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.5} />
            <span>Quay lại</span>
          </button>
          {showStudentHeader && (
            <button
              type="button"
              className="ai-topbar-student"
              onClick={() => navigate(screens.settings)}
              aria-label={`Mở cài đặt AI cho ${studentName}`}
            >
              <span className="ai-student-avatar" aria-hidden="true">
                <span>{studentName.trim().charAt(0).toUpperCase() || 'U'}</span>
                {studentAvatarUrl && (
                  <img
                    src={studentAvatarUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                )}
              </span>
              <span className="ai-topbar-student-name">{studentName}</span>
            </button>
          )}
          <div className="ai-topbar-actions">
            <button
              type="button"
              className="ai-topbar-link ai-translation-toggle"
              onClick={togglePinyinVisibility}
              aria-label={showPinyin ? 'Ẩn pinyin' : 'Hiện pinyin'}
              aria-pressed={showPinyin}
              title={showPinyin ? 'Ẩn pinyin' : 'Hiện pinyin'}
            >
              {showPinyin
                ? <EyeOff aria-hidden="true" size={16} strokeWidth={1.5} />
                : <Eye aria-hidden="true" size={16} strokeWidth={1.5} />}
              <span>Pinyin</span>
            </button>
            <button
              type="button"
              className="ai-topbar-link ai-translation-toggle"
              onClick={toggleVietnameseVisibility}
              aria-label={showVietnamese ? 'Ẩn tiếng Việt' : 'Hiện tiếng Việt'}
              aria-pressed={showVietnamese}
              title={showVietnamese ? 'Ẩn tiếng Việt' : 'Hiện tiếng Việt'}
            >
              {showVietnamese
                ? <EyeOff aria-hidden="true" size={16} strokeWidth={1.5} />
                : <Eye aria-hidden="true" size={16} strokeWidth={1.5} />}
              <span>Tiếng Việt</span>
            </button>
            <button
              type="button"
              className="ai-topbar-link ai-translation-toggle"
              onClick={toggleStructureVisibility}
              aria-label={showStructure ? 'Ẩn cấu trúc câu' : 'Hiện cấu trúc câu'}
              aria-pressed={showStructure}
              title={showStructure ? 'Ẩn cấu trúc câu' : 'Hiện cấu trúc câu'}
            >
              <ListTree aria-hidden="true" size={16} strokeWidth={1.5} />
              <span>Cấu trúc</span>
            </button>
            {showConversationAction && screen !== screens.history && (
              <button
                type="button"
                className="ai-topbar-link"
                onClick={openConversationHistory}
                disabled={busy || historyLoading}
              >
                <Clock3 aria-hidden="true" size={16} strokeWidth={1.5} />
                <span>Lịch sử</span>
              </button>
            )}
            {showConversationAction && (
              <button
                type="button"
                className="ai-topbar-link"
                onClick={() => {
                  resetActiveConversation();
                  setHistory([]);
                  setScreen(screens.chooseMode);
                }}
              >
                <MessageCircle aria-hidden="true" size={16} strokeWidth={1.5} />
                {isConversation ? (
                  <>
                    {/* Điện thoại hẹp chỉ đủ chỗ cho nhãn ngắn khi có 5 nút. */}
                    <span className="ai-topbar-label-long">Hội thoại mới</span>
                    <span className="ai-topbar-label-short" aria-hidden="true">Mới</span>
                  </>
                ) : (
                  <span>Luyện nói</span>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {visibleError && (
        <div className="ai-error" role="alert">
          <span>{visibleError}</span>
          <button
            type="button"
            onClick={() => {
              if (voicePlaybackError) cancelAutoSpeech();
              else setError('');
            }}
            aria-label="Đóng thông báo"
          >
            ×
          </button>
        </div>
      )}

      {startConfirmationOpen && (
        <div className="ai-ready-overlay">
          <section
            className="ai-ready-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-ready-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') cancelConversationStart();
            }}
          >
            <h2 id="ai-ready-title">Bạn có sẵn sàng cuộc hội thoại không?</h2>
            <p>
              Khi bạn chọn Có, {chatbotName} sẽ bắt đầu sau khi chuẩn bị xong
              câu trả lời và giọng nói.
            </p>
            <div className="ai-ready-actions">
              <button
                type="button"
                className="ai-ready-cancel"
                onClick={cancelConversationStart}
              >
                Chưa
              </button>
              <button
                type="button"
                className="ai-start-button ai-ready-confirm"
                onClick={confirmConversationStart}
                autoFocus
              >
                Có
              </button>
            </div>
          </section>
        </div>
      )}

      {screen === screens.home && (
        <section className="ai-stage">
          <div className="ai-panel ai-home-panel">
            <p className="ai-home-prompt">
              Hôm nay bạn muốn học gì?
            </p>
            <div className="ai-home-actions">
              <button
                type="button"
                onClick={() => navigate(screens.chooseMode)}
                disabled={busy}
              >
                Nói chuyện với AI
              </button>
              <button
                type="button"
                onClick={() => navigate(screens.practice)}
                disabled={busy}
              >
                Luyện đặt câu
              </button>
            </div>
          </div>
        </section>
      )}

      {screen === screens.history && renderConversationHistory()}

      {screen === screens.chooseMode && (
        <section className="ai-stage">
          <div className="ai-panel ai-choice-panel">
            <h1>Chọn cách luyện nói</h1>
            <div className="ai-choice-content">
              <EmotionIllustration
                activeProfile={voiceSettings.activeProfile}
                chatbotName={chatbotName}
                expression={currentExpression}
              />
              <div className="ai-mode-options">
                <button
                  type="button"
                  className="ai-mode-card ai-mode-scenario"
                  onClick={() => navigate(screens.chooseScenario)}
                  disabled={busy}
                >
                  Hội thoại theo chủ đề và tình huống có sẵn
                </button>
                <button
                  type="button"
                  className="ai-mode-card ai-mode-random"
                  onClick={openRandomConversation}
                  disabled={busy}
                >
                  Hội thoại ngẫu nhiên trong chủ đề du lịch
                </button>
              </div>
            </div>
            {busy && <p className="ai-thinking" role="status">Đang tạo hội thoại...</p>}
          </div>
        </section>
      )}

      {screen === screens.chooseScenario && (
        <section className="ai-stage">
          <div className="ai-panel ai-scenario-panel">
            <h1>Chọn tình huống du lịch</h1>
            <div className="ai-scenario-options">
              {AI_SCENARIOS.map((scenario) => (
                <button
                  type="button"
                  className="ai-scenario-option"
                  key={scenario.id}
                  onClick={() => openTopicConversation(scenario)}
                  disabled={busy}
                >
                  <strong>{scenario.title}</strong>
                  <span>{scenario.description}</span>
                </button>
              ))}
            </div>
            {busy && <p className="ai-thinking" role="status">Đang mở tình huống...</p>}
          </div>
        </section>
      )}

      {screen === screens.randomTalk && (
        <section className="ai-stage">
          <div className="ai-panel ai-random-panel">
            <EmotionIllustration
              activeProfile={voiceSettings.activeProfile}
              chatbotName={chatbotName}
              expression={currentExpression}
            />
            <div className="ai-dialogue-area">
              <h1>Hội thoại ngẫu nhiên</h1>
              <p className="ai-scenario-description">
                Cùng chọn ngôn ngữ và chủ đề du lịch trước khi bắt đầu.
              </p>
              {!messages.length && !busy && (
                <button
                  type="button"
                  className="ai-start-button"
                  onClick={retryRandomOpening}
                >
                  Bắt đầu hội thoại
                </button>
              )}
              {renderMessages()}
              {renderComposer('Nói hoặc nhập bằng tiếng Trung')}
            </div>
          </div>
        </section>
      )}

      {screen === screens.story && (
        <section className="ai-stage">
          <div className="ai-panel ai-story-panel">
            <div className="ai-story-row">
              <EmotionIllustration
                activeProfile={voiceSettings.activeProfile}
                chatbotName={chatbotName}
                expression={currentExpression}
                showFullBody
              />
              <div className="ai-story-content">
                <p className="ai-story-kicker">Luyện nói theo tình huống</p>
                <h1>{activeScenario?.title}</h1>
                <p>{activeScenario?.description}</p>
                <p>{activeScenario?.role}</p>
                <button
                  type="button"
                  className="ai-start-button"
                  onClick={requestConversationStart}
                  disabled={busy}
                >
                  {busy ? 'Đang bắt đầu...' : 'Bắt đầu hội thoại'}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {screen === screens.practice && (
        <section className="ai-stage">
          <SentencePractice
            accessToken={accessToken}
            onSpeak={(text, id) => {
              cancelAutoSpeech();
              void speakChinese(text, id);
            }}
            showPinyin={showPinyin}
            showVietnamese={showVietnamese}
            formatError={getUserFacingAIError}
          />
        </section>
      )}

      {screen === screens.conversation && (
        <section className="ai-stage">
          <div className="ai-panel ai-chat-panel">
            <EmotionIllustration
              activeProfile={voiceSettings.activeProfile}
              chatbotName={chatbotName}
              expression={currentExpression}
            />
            <div className="ai-chat-content">
              {activeScenario && (
                <div className="ai-chat-scenario">
                  <strong>{activeScenario.title}</strong>
                  <span>{activeScenario.role}</span>
                </div>
              )}
              {renderMessages()}
              {renderComposer('Nhập câu trả lời')}
            </div>
          </div>
        </section>
      )}

      {screen === screens.settings && (
        <section className="ai-stage">
          <form className="ai-panel ai-settings-panel" onSubmit={saveVoiceSettings}>
            <div className="ai-settings-heading">
              <h1>Tùy chỉnh giọng và cách xưng hô AI</h1>
              <p>Chọn giọng AI và cách xưng hô; cách xưng hô được lưu theo tài khoản.</p>
            </div>
            <div className="ai-settings-field">
              <label htmlFor="ai-assistant-pronoun">AI tự xưng là</label>
              <input
                id="ai-assistant-pronoun"
                maxLength={32}
                required
                value={addressPreferences.assistant_pronoun}
                onChange={(event) => {
                  setSettingsSaved(false);
                  setAddressPreferences((previous) => ({
                    ...previous,
                    assistant_pronoun: event.target.value,
                  }));
                }}
              />
            </div>
            <div className="ai-settings-field">
              <label htmlFor="ai-user-pronoun">AI gọi bạn là</label>
              <input
                id="ai-user-pronoun"
                maxLength={32}
                required
                value={addressPreferences.user_pronoun}
                onChange={(event) => {
                  setSettingsSaved(false);
                  setAddressPreferences((previous) => ({
                    ...previous,
                    user_pronoun: event.target.value,
                  }));
                }}
              />
            </div>
            <div className="ai-settings-profiles" role="group" aria-label="Chọn hồ sơ giọng AI">
              {['male', 'female'].map((profile) => (
                <button
                  type="button"
                  className={`ai-settings-profile ${voiceSettings.activeProfile === profile ? 'is-selected' : ''}`}
                  key={profile}
                  aria-pressed={voiceSettings.activeProfile === profile}
                  onClick={() => selectVoiceProfile(profile)}
                >
                  <span>{profile === 'male' ? 'Giọng nam' : 'Giọng nữ'}</span>
                  <strong>{voiceSettings.profiles[profile].name}</strong>
                </button>
              ))}
            </div>
            <div className="ai-settings-field">
              <label htmlFor="ai-chatbot-name">
                Tên AI cho {voiceSettings.activeProfile === 'male' ? 'giọng nam' : 'giọng nữ'}
              </label>
              <input
                id="ai-chatbot-name"
                aria-label="Tên chatbot"
                maxLength={40}
                value={activeProfile.name}
                onChange={(event) => updateActiveVoiceProfile('name', event.target.value)}
              />
            </div>
            <div className="ai-settings-field">
              <label htmlFor="ai-voice-source">Nguồn giọng đọc</label>
              <select
                id="ai-voice-source"
                value={activeProfile.voiceSource || 'server'}
                onChange={(event) => updateActiveVoiceProfile('voiceSource', event.target.value)}
              >
                <option value="server">Giọng máy chủ (admin quản lý)</option>
                <option value="browser">Giọng trình duyệt (có sẵn trên thiết bị)</option>
              </select>
            </div>
            {useBrowserVoice ? (
              <div className="ai-settings-field">
                <label htmlFor="ai-browser-voice">Giọng tiếng Trung của trình duyệt</label>
                <select
                  id="ai-browser-voice"
                  value={selectedBrowserVoice?.voiceURI || ''}
                  onChange={(event) => updateActiveVoiceProfile('browserVoiceURI', event.target.value)}
                  disabled={!browserVoices.length}
                >
                  {!browserVoices.length && (
                    <option value="">Thiết bị chưa có giọng tiếng Trung</option>
                  )}
                  {browserVoices.map((voice) => (
                    <option key={`${voice.voiceURI}-${voice.name}`} value={voice.voiceURI}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </select>
                <p className="ai-settings-note">
                  Dùng giọng đọc tích hợp sẵn của trình duyệt/thiết bị (ví dụ Xiaoxiao, Yunjian trong Edge/Chrome) với phát âm tiếng Trung phổ thông chuẩn; không cần máy chủ tổng hợp. Giọng nam/nữ tùy thuộc giọng đã cài trên thiết bị.
                </p>
              </div>
            ) : (
              <div className="ai-settings-field">
                <label htmlFor="ai-speech-voice">Giọng TTS tiếng Trung</label>
                <select
                  id="ai-speech-voice"
                  value={selectedVoiceId}
                  onChange={(event) => updateActiveVoiceProfile('ttsVoiceId', event.target.value)}
                  disabled={!selectableTTSVoices.length}
                >
                  {!selectableTTSVoices.length && (
                    <option value="">
                      {expectedVoiceGender === 'male'
                        ? 'Admin chưa thêm giọng nam tiếng Trung'
                        : 'Admin chưa thêm giọng nữ tiếng Trung'}
                    </option>
                  )}
                  {selectableTTSVoices.map((voice) => (
                    <option key={voice.id} value={String(voice.id)}>
                      {voice.display_name} ({voice.voice_id})
                    </option>
                  ))}
                </select>
                <p className="ai-settings-note">
                  Danh sách giọng do quản trị viên cung cấp; hồ sơ nam không thể chọn giọng nữ, và ngược lại.
                </p>
              </div>
            )}
            <div className="ai-settings-actions">
              <button type="submit">Lưu cài đặt</button>
              <button
                type="button"
                className="ai-settings-preview"
                onClick={() => speakChinese('你好，很高兴认识你。')}
                disabled={useBrowserVoice ? !browserVoices.length : !selectedVoiceId}
              >
                <Volume2 aria-hidden="true" size={16} strokeWidth={1.5} />
                Nghe thử giọng
              </button>
            </div>
            {settingsSaved && (
              <p className="ai-settings-saved" role="status">
                Đã lưu cài đặt AI và cách xưng hô cho tài khoản của bạn.
              </p>
            )}
          </form>
        </section>
      )}
    </main>
  );
}

function Composer({
  draft,
  setDraft,
  onSubmit,
  onMode,
  onRecord,
  recording,
  disabled,
  showVoice,
  placeholder,
  chatbotName,
  transferProgress,
  transferProcessing,
}) {
  return (
    <>
      {transferProgress && (
        <div className="ai-composer-transfer">
          <TransferProgress
            direction="upload"
            progress={transferProgress}
            processing={transferProcessing}
          />
        </div>
      )}
      <form className="ai-composer" onSubmit={onSubmit}>
        <button
          type="button"
          className="ai-composer-icon"
          aria-label="Chọn kiểu hội thoại"
          onClick={onMode}
          disabled={disabled || recording}
        >
          <Plus aria-hidden="true" size={16} strokeWidth={1.5} />
        </button>
        <input
          className="ai-composer-input"
          aria-label="Nhập nội dung muốn trò chuyện"
          placeholder={placeholder || `Trò chuyện cùng ${chatbotName}`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={disabled}
        />
        {showVoice && (
          <button
            type="button"
            className={`ai-composer-icon ai-record-button ${recording ? 'is-recording' : ''}`}
            aria-label={recording ? 'Dừng ghi âm' : 'Bắt đầu ghi âm'}
            onClick={onRecord}
            disabled={disabled}
          >
            {recording
              ? <MicOff aria-hidden="true" size={16} strokeWidth={1.5} />
              : <Mic aria-hidden="true" size={16} strokeWidth={1.5} />}
          </button>
        )}
        <button
          type="submit"
          className="ai-composer-icon"
          aria-label="Gửi tin nhắn"
          disabled={disabled || !draft.trim()}
        >
          <ArrowUp aria-hidden="true" size={16} strokeWidth={1.5} />
        </button>
      </form>
    </>
  );
}

function EmotionIllustration({ activeProfile, chatbotName, expression, showFullBody = false }) {
  const character = activeProfile === 'female' ? 'li-muwan' : 'wang-lin';
  const expressionLabel = expressionLabels[expression] || expressionLabels.idle;

  return (
    <div className="ai-emotion-illustration" data-expression={expression}>
      <div className="ai-character-stage" aria-hidden="true">
        <HanMateAvatar
          character={character}
          emotion={expression === 'greeting' ? 'waving' : expression}
          talking={expression === 'speaking'}
        />
      </div>
      {showFullBody && (
        <img
          className="ai-character-fullbody"
          src={`/characters/${character}-3d.jpg`}
          alt=""
          loading="lazy"
        />
      )}
      <strong className="ai-character-status" aria-live="polite">
        {expressionLabel}
      </strong>
      {expression === 'greeting' && (
        <p className="ai-character-greeting"><span lang="zh-Hans">你好！</span>Hôm nay bạn muốn luyện chủ đề nào?</p>
      )}
      <p>{chatbotName} đồng hành cùng bạn trong hội thoại</p>
    </div>
  );
}
