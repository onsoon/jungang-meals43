const SCHOOL = { officeCode: "C10", schoolCode: "7150107", name: "부산중앙고등학교" };

const API_URL = "https://open.neis.go.kr/hub/mealServiceDietInfo";
const ALLERGENS = [
  "난류", "우유", "메밀", "땅콩", "대두", "밀", "고등어", "게", "새우",
  "돼지고기", "복숭아", "토마토", "아황산류", "호두", "닭고기", "쇠고기", "오징어", "조개류", "잣",
];
const MEALS = [
  { code: "1", name: "조식" },
  { code: "2", name: "중식" },
  { code: "3", name: "석식" },
];
const mealList = document.querySelector("#meal-list");
const statusElement = document.querySelector("#status");
const refreshButton = document.querySelector("#refresh");
const todayElement = document.querySelector("#today");
const apiSource = document.querySelector("#api-source");
const sampleSource = document.querySelector("#sample-source");
const KEY_STORAGE_NAME = "neis-meal-api-key";
const keyInput = document.querySelector("#api-key");
const keyStatus = document.querySelector("#key-status");
const datePicker = document.querySelector("#date-picker");
const weekDays = document.querySelector("#week-days");
let selectedDate = getToday();
let followingToday = true;
let requestId = 0;
let activeController;
const ALLERGY_STORAGE_NAME = "neis-meal-allergies";
const allergyStatus = document.querySelector("#allergy-status");
let selectedAllergies = new Set();
let renderedDishes = [];

try {
  const saved = JSON.parse(localStorage.getItem(ALLERGY_STORAGE_NAME) ?? "[]");
  if (Array.isArray(saved)) {
    selectedAllergies = new Set(saved.filter((code) => Number.isInteger(code) && code >= 1 && code <= ALLERGENS.length));
  }
} catch {
  allergyStatus.textContent = "저장된 선택을 불러오지 못했어요. 다시 선택해 주세요.";
}

function updateAllergyWarnings() {
  renderedDishes.forEach(({ item, label, name, codes, warning }) => {
    const matches = codes.filter((code) => selectedAllergies.has(code));
    item.className = matches.length ? "allergy-warning" : "";
    label.textContent = matches.length ? `⚠ ${name}` : name;
    warning.hidden = !matches.length;
    warning.textContent = matches.length
      ? `${matches.map((code) => `${code} ${ALLERGENS[code - 1]}`).join(", ")} 주의`
      : "";
  });
}

ALLERGENS.forEach((name, index) => {
  const code = index + 1;
  const label = document.createElement("label");
  label.className = "allergy-option";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.value = String(code);
  checkbox.checked = selectedAllergies.has(code);
  const text = document.createElement("span");
  text.textContent = `${code} ${name}`;
  label.append(checkbox, text);
  checkbox.addEventListener("change", () => {
    if (checkbox.checked) selectedAllergies.add(code);
    else selectedAllergies.delete(code);
    updateAllergyWarnings();
    try {
      localStorage.setItem(ALLERGY_STORAGE_NAME, JSON.stringify([...selectedAllergies]));
      allergyStatus.textContent = selectedAllergies.size ? `${selectedAllergies.size}개 선택을 저장했어요.` : "선택을 모두 해제했어요.";
    } catch {
      allergyStatus.textContent = "현재 화면에 적용했지만 저장하지 못했어요. 다음 방문에는 다시 선택해 주세요.";
    }
  });
  document.querySelector("#allergy-options").append(label);
});

document.querySelector("#school-name").textContent = SCHOOL.name;
document.title = `오늘의 급식 | ${SCHOOL.name}`;

function readApiKey() {
  try {
    return (localStorage.getItem(KEY_STORAGE_NAME) ?? "").trim();
  } catch {
    keyStatus.textContent = "브라우저 저장소를 사용할 수 없어 키 없이 조회합니다.";
    return "";
  }
}

function refreshAfterSettings() {
  loadMeals();
}

document.querySelector("#key-form").addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    const key = keyInput.value.trim();
    if (key) localStorage.setItem(KEY_STORAGE_NAME, key);
    else localStorage.removeItem(KEY_STORAGE_NAME);
    keyStatus.textContent = key
      ? "이 브라우저에 저장했어요. 저장된 키로 다시 조회합니다."
      : "저장된 키를 지웠어요. 키 없이 다시 조회합니다.";
    refreshAfterSettings();
  } catch {
    keyStatus.textContent = "저장하지 못했어요. 브라우저 저장소 설정을 확인해 주세요.";
  } finally {
    keyInput.value = "";
  }
});

document.querySelector("#delete-key").addEventListener("click", () => {
  keyInput.value = "";
  try {
    localStorage.removeItem(KEY_STORAGE_NAME);
    keyStatus.textContent = "저장된 키를 지웠어요. 키 없이 다시 조회합니다.";
    refreshAfterSettings();
  } catch {
    keyStatus.textContent = "키를 삭제하지 못했어요. 브라우저 저장소 설정을 확인해 주세요.";
  }
});

if (readApiKey()) keyStatus.textContent = "이 브라우저에 저장된 인증키를 사용합니다.";

// 기기의 시간대에 관계없이 한국 날짜로 조회합니다.
function getToday() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type).value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function isValidDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "1900-01-01" || date > "9999-12-31") return false;
  const value = new Date(`${date}T12:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

function shiftDate(date, days) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function updateDateControls() {
  todayElement.dateTime = selectedDate;
  todayElement.textContent = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "UTC", year: "numeric", month: "long", day: "numeric", weekday: "long",
  }).format(new Date(`${selectedDate}T12:00:00Z`));
  document.querySelector("#date-label").textContent = selectedDate === getToday() ? "오늘 날짜" : "선택한 날짜";
  document.querySelector("#meals-title").textContent = selectedDate === getToday() ? "오늘의 식탁 😋" : "그날의 식탁 😋";
  datePicker.value = selectedDate;
  document.querySelector("#prev-date").disabled = !isValidDate(shiftDate(selectedDate, -1));
  document.querySelector("#next-date").disabled = !isValidDate(shiftDate(selectedDate, 1));
  const weekday = new Date(`${selectedDate}T12:00:00Z`).getUTCDay();
  const monday = shiftDate(selectedDate, -((weekday + 6) % 7));
  weekDays.replaceChildren();
  ["월", "화", "수", "목", "금", "토", "일"].forEach((name, index) => {
    const date = shiftDate(monday, index);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.className = index >= 5 ? "weekend" : "";
    button.disabled = !isValidDate(date);
    button.setAttribute("aria-pressed", String(date === selectedDate));
    button.setAttribute("aria-label", `${date} ${name}요일`);
    const number = document.createElement("span");
    number.textContent = String(Number(date.slice(-2)));
    button.append(number);
    button.addEventListener("click", () => selectDate(date));
    weekDays.append(button);
  });
}

function selectDate(date) {
  if (!isValidDate(date)) {
    datePicker.value = selectedDate;
    return;
  }
  selectedDate = date;
  followingToday = date === getToday();
  loadMeals();
}

function parseDish(dish) {
  let name = dish.trim();
  const codes = new Set();
  // 메뉴 끝의 (1.5.6), 1.5.6., (2) 형식만 읽어 메뉴 자체의 숫자는 유지합니다.
  const suffix = /(?:\(\s*\d+(?:\s*\.\s*\d+)*\s*\.?\s*\)|\d+(?:\s*\.\s*\d+)+\s*\.?|\d+\s*\.)\s*$/;
  let match;
  while ((match = name.match(suffix))) {
    const found = match[0].match(/\d+/g).map(Number);
    // 알 수 없는 번호는 원문에 남겨 정보가 사라지지 않게 합니다.
    if (found.some((code) => code < 1 || code > ALLERGENS.length)) break;
    const remaining = name.slice(0, match.index).trim();
    if (!remaining) break;
    found.forEach((code) => codes.add(code));
    name = remaining;
  }
  return { name, codes: [...codes].sort((a, b) => a - b) };
}

function splitLines(value) {
  return typeof value === "string"
    ? value.split(/<br\s*\/?\s*>|&lt;br\s*\/?\s*&gt;|\r?\n/i)
      .map((line) => line.replace(/&nbsp;/gi, " ").trim()).filter(Boolean)
    : [];
}

function renderMeals(rows = [], emptyMessage = "오늘은 급식이 없어요") {
  renderedDishes = [];
  mealList.replaceChildren();
  MEALS.forEach((type) => {
    const meal = rows.find((row) => String(row.MMEAL_SC_CODE) === type.code);
    const card = document.createElement("article");
    card.className = "meal-card";
    const heading = document.createElement("div");
    heading.className = "meal-heading";
    const number = document.createElement("span");
    number.className = "meal-number";
    number.textContent = type.code.padStart(2, "0");
    number.setAttribute("aria-hidden", "true");
    const title = document.createElement("h3");
    title.textContent = type.name;
    heading.append(number, title);
    card.append(heading);
    const dishes = splitLines(meal?.DDISH_NM);
    if (dishes.length) {
      const menu = document.createElement("ul");
      menu.className = "menu";
      dishes.forEach((dish) => {
        const item = document.createElement("li");
        const { name, codes } = parseDish(dish);
        const label = document.createElement("span");
        label.className = "dish-name";
        // 외부 데이터는 HTML로 실행하지 않고 텍스트로 표시합니다.
        label.textContent = name;
        item.append(label);
        if (codes.length) {
          const tags = document.createElement("span");
          tags.className = "allergen-tags";
          tags.setAttribute("role", "group");
          tags.setAttribute("aria-label", "알레르기 유발 식품");
          codes.forEach((code) => {
            const tag = document.createElement("span");
            tag.className = "allergen-tag";
            tag.textContent = `${code} ${ALLERGENS[code - 1]}`;
            tags.append(tag);
          });
          item.append(tags);
        }
        const warning = document.createElement("span");
        warning.className = "allergy-warning-text";
        warning.hidden = true;
        item.append(warning);
        renderedDishes.push({ item, label, name, codes, warning });
        menu.append(item);
      });
      card.append(menu);
    } else {
      const message = document.createElement("p");
      message.className = "message";
      message.textContent = meal ? "등록된 메뉴가 없습니다." : emptyMessage;
      card.append(message);
    }
    const calories = document.createElement("p");
    calories.className = "calories";
    calories.textContent = meal ? `열량 · ${meal.CAL_INFO || "정보 없음"}` : "열량 · —";
    card.append(calories);
    const nutrition = document.createElement("details");
    nutrition.className = "nutrition";
    const summary = document.createElement("summary");
    summary.textContent = "영양 정보 보기";
    nutrition.append(summary);
    const nutrients = splitLines(meal?.NTR_INFO);
    if (nutrients.length) {
      const list = document.createElement("ul");
      list.className = "nutrition-list";
      nutrients.forEach((line) => {
        const item = document.createElement("li");
        item.textContent = line;
        list.append(item);
      });
      nutrition.append(list);
    } else {
      const note = document.createElement("p");
      note.className = "settings-help";
      note.textContent = "등록된 영양 정보가 없습니다.";
      nutrition.append(note);
    }
    card.append(nutrition);
    mealList.append(card);
  });
  updateAllergyWarnings();
}

async function loadMeals() {
  const currentRequest = ++requestId;
  activeController?.abort();
  if (followingToday) selectedDate = getToday();
  const date = selectedDate.replaceAll("-", "");
  const noMealMessage = selectedDate === getToday() ? "오늘은 급식이 없어요" : "이날은 급식이 없어요";
  updateDateControls();
  refreshButton.disabled = true;
  mealList.setAttribute("aria-busy", "true");
  statusElement.classList.remove("error");
  apiSource.hidden = false;
  sampleSource.hidden = true;
  statusElement.textContent = "급식 정보를 불러오는 중입니다.";
  renderMeals([], "불러오는 중입니다…");

  // 키 값은 파일에 저장하지 않고 요청할 때 브라우저 저장소에서만 읽습니다.
  const params = new URLSearchParams({
    Type: "json", pIndex: "1", pSize: "5",
    ATPT_OFCDC_SC_CODE: SCHOOL.officeCode,
    SD_SCHUL_CODE: SCHOOL.schoolCode,
    MLSV_YMD: date,
  });
  const apiKey = readApiKey();
  if (apiKey) params.set("KEY", apiKey);
  const controller = new AbortController();
  activeController = controller;
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${API_URL}?${params}`, {
      signal: controller.signal, cache: "no-store", credentials: "omit",
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    // 빠르게 날짜를 바꿔도 이전 요청이 새 식단을 덮어쓰지 않게 합니다.
    if (currentRequest !== requestId) return;
    const service = data.mealServiceDietInfo;
    const result = data.RESULT ?? (Array.isArray(service)
      ? service.flatMap((part) => part.head ?? []).find((part) => part.RESULT)?.RESULT
      : undefined);
    if (result?.CODE === "INFO-200") {
      renderMeals([], noMealMessage);
      statusElement.textContent = noMealMessage;
      return;
    }
    if (result && result.CODE !== "INFO-000") throw new Error(result.CODE);
    if (!Array.isArray(service)) throw new Error("잘못된 API 응답");
    const rows = service.flatMap((part) => Array.isArray(part.row) ? part.row : [])
      .filter((row) => row.MLSV_YMD === date);
    renderMeals(rows, noMealMessage);
    const updatedAt = new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit",
    }).format(new Date());
    statusElement.textContent = rows.length
      ? `나이스에서 조회했습니다. · 마지막 확인 ${updatedAt}`
      : noMealMessage;
  } catch (error) {
    if (currentRequest !== requestId) return;
    // 요청 URL과 오류 객체에는 키가 포함될 수 있어 콘솔에 출력하지 않습니다.
    renderMeals(SAMPLE_DATA);
    apiSource.hidden = true;
    sampleSource.hidden = false;
    statusElement.classList.add("error");
    statusElement.textContent = error.name === "AbortError"
      ? "예시 데이터 · 응답 시간이 초과되어 하루치 예시 급식을 보여 드려요. 실제 학교 식단이 아닙니다. 새로고침으로 다시 시도해 주세요."
      : "예시 데이터 · 급식 정보를 불러오지 못해 하루치 예시 급식을 보여 드려요. 실제 학교 식단이 아닙니다. 새로고침으로 다시 시도해 주세요.";
  } finally {
    clearTimeout(timeout);
    if (currentRequest === requestId) {
      refreshButton.disabled = false;
      mealList.setAttribute("aria-busy", "false");
    }
  }
}

refreshButton.addEventListener("click", loadMeals);
document.querySelector("#prev-date").addEventListener("click", () => selectDate(shiftDate(selectedDate, -1)));
document.querySelector("#next-date").addEventListener("click", () => selectDate(shiftDate(selectedDate, 1)));
document.querySelector("#go-today").addEventListener("click", () => selectDate(getToday()));
datePicker.addEventListener("change", () => selectDate(datePicker.value));
document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
    || event.target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='slider']")) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    selectDate(shiftDate(selectedDate, event.key === "ArrowLeft" ? -1 : 1));
  }
});
// 화면을 보고 있을 때 5분마다 재조회합니다.
setInterval(() => {
  if (!document.hidden) loadMeals();
}, 5 * 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && followingToday && getToday() !== selectedDate) loadMeals();
});
loadMeals();
