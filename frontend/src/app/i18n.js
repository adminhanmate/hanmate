import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import vi from '../locales/vi.json';
import en from '../locales/en.json';
import zh from '../locales/zh.json';

const LANG_KEY = 'lang'; // key lưu ngôn ngữ đã chọn trong localStorage

function getInitialLanguage() {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === 'vi' || saved === 'en' || saved === 'zh') {
    return saved;
  }
  return 'vi';
}

i18n.use(initReactI18next).init({
  resources: {
    vi: { translation: vi },
    en: { translation: en },
    zh: { translation: zh },
  },

  lng: getInitialLanguage(),
  fallbackLng: 'vi',

  interpolation: {
    escapeValue: false,
  },
});

// Ghi nhớ lựa chọn ngôn ngữ mỗi khi người dùng đổi, để lần sau vào lại
// vẫn giữ đúng ngôn ngữ đã chọn.
i18n.on('languageChanged', (lng) => {
  localStorage.setItem(LANG_KEY, lng);
});

export default i18n;
