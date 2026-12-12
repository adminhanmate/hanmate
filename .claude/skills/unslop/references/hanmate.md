# HanMate project notes

Adaptation of the unslop skill for the HanMate repository (CC BY 4.0, credit preserved in SKILL.md).
Read this file first when unslopping any screen in this project. The main SKILL.md passes still
apply; this file only supplies the product facts and starting points. Still derive the five-line
direction per run and wait for the user's answer before editing (SKILL.md step 4).

## Product facts

- HanMate is a Chinese-learning website (HSK curriculum) for Vietnamese learners, with STUDENT,
  TEACHER and ADMIN roles. The AI tutor teaches practical travel Chinese (airport, hotel,
  restaurant, shopping, directions, transport) in text and voice.
- Stack: React + Vite, plain CSS with variables (no Tailwind), lucide-react icons already in use,
  i18n in `frontend/src/locales/{vi,en,zh}.json`. Do not add a UI framework or icon set.
- Screens worth unslopping, in order: AI chat (`frontend/src/features/ai/components/AIExperience.jsx`),
  Admin "Tài liệu AI" (`frontend/src/features/admin/sections/ai-data/`), landing page, dashboards.

## Starting direction (confirm or revise per run)

- **Product:** A patient Chinese tutor for Vietnamese learners, in the website they already study in.
- **Character:** patient, precise, quietly encouraging.
- **World:** a study desk beside a travel map — ink-blue neutrals, one blue accent, paper-white
  highlights. The two tutor portraits (Vương Lâm, Lý Mộ Uyển) are the product's real material.
- **Moments:** the tutor portrait panel beside the chat; the three-line answer rhythm
  (Han, then muted Pinyin, then Vietnamese meaning) — colour and detail live here, not in the chrome.
- **Signature:** the quiet muted Pinyin line directly under every Chinese line. One detail, used
  consistently; it only belongs to a Chinese tutor for Vietnamese speakers.

## Existing tokens to keep or audit (`frontend/src/styles/base.css`)

- Dark: background `#0b1120`, surface `#18243a`, text `#f1f5fb`, muted `#aab7ca`, border `#2b3b54`,
  primary `#66a9ff`. Light: background `#f3f7fc`, surface `#ffffff`, text `#172033`,
  muted `#637087`, border `#d8e1ee`, primary `#2479d8`. Radii: 8 / 12 / 18. Motion: 150/220/320ms.
- The blue primary is the existing brand accent: keep it as the one accent in chrome and check
  contrast per pass 2 instead of inventing a new hue.
- Audit starting points (verify on screen, do not assume): radial primary washes and glow shadows
  in `frontend/src/styles/main.css`, the violet `--teacher` token used outside role markers,
  uppercase tracked eyebrows such as "DỮ LIỆU ĐỒ ÁN AI" in admin pages, and any emoji in labels.
- Type: `Be Vietnam Pro` appears in landing styles; base stack is system-ui with
  `Microsoft YaHei UI` for Chinese. For Chinese text, references/cjk.md rules win.
  Note `html { font-size: 62.5% }`, so 1rem = 10px when checking spacing values against the 4px grid.

## Rules specific to this project

- Keep every feature, section order and i18n key structure. Copy changes go into all three locale
  files (vi/en/zh) so nothing breaks language switching.
- Keep the tutor portraits and expression images as the visual material; do not replace them with
  generated blobs or stock decoration.
- Never rename the product. Never invent claims about the AI's accuracy or capabilities in copy.
