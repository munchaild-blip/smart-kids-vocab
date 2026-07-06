// app.js

// State management
let state = {
  user: null, // { name: '', grade: 3|6 }
  parentPin: '1111', // default parent PIN
  dailyData: {}, // YYYY-MM-DD -> { words: [], studied: false, testCompleted: false, testScore: 0, wrongWords: [] }
  weeklyTests: [], // List of { date: YYYY-MM-DD, score: 0, total: 0 }
  globalWrongWords: {}, // wordId -> count
  simulatedDate: null // YYYY-MM-DD
};

// Current active session values
let activeSession = {
  currentWordIndex: 0,
  dailyWords: [], // List of word objects
  testWords: [],  // Words to test (Daily or Weekly)
  testIndex: 0,
  testScore: 0,
  testWrongWords: [],
  testAnswers: [], // User answers
  isWeeklyTest: false,
  pinEntered: '',
  timerInterval: null,
  testStartTime: null
};

// DOM Elements
const screens = {
  profile: document.getElementById('screen-profile'),
  home: document.getElementById('screen-home'),
  study: document.getElementById('screen-study'),
  test: document.getElementById('screen-test'),
  result: document.getElementById('screen-result'),
  parentAuth: document.getElementById('screen-parent-auth'),
  parentDashboard: document.getElementById('screen-parent-dashboard'),
  vocabList: document.getElementById('screen-vocab-list')
};

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
  loadFromLocalStorage();
  setupEventListeners();
  initSimulatedDate();
  
  if (state.user) {
    showScreen('home');
    updateHomeUI();
  } else {
    showScreen('profile');
  }

  // Register Service Worker for PWA
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
      .then(reg => console.log('Service Worker registered', reg))
      .catch(err => console.log('Service Worker registration failed', err));
  }
});

// Load from LocalStorage
function loadFromLocalStorage() {
  const savedUser = localStorage.getItem('smart_kids_user');
  const savedPin = localStorage.getItem('smart_kids_parent_pin');
  const savedDaily = localStorage.getItem('smart_kids_daily');
  const savedWeekly = localStorage.getItem('smart_kids_weekly');
  const savedGlobalWrong = localStorage.getItem('smart_kids_wrong_words_global');

  if (savedUser) state.user = JSON.parse(savedUser);
  if (savedPin) state.parentPin = savedPin;
  if (savedDaily) state.dailyData = JSON.parse(savedDaily);
  if (savedWeekly) state.weeklyTests = JSON.parse(savedWeekly);
  if (savedGlobalWrong) state.globalWrongWords = JSON.parse(savedGlobalWrong);
}

// Save to LocalStorage
function saveToLocalStorage() {
  localStorage.setItem('smart_kids_user', JSON.stringify(state.user));
  localStorage.setItem('smart_kids_parent_pin', state.parentPin);
  localStorage.setItem('smart_kids_daily', JSON.stringify(state.dailyData));
  localStorage.setItem('smart_kids_weekly', JSON.stringify(state.weeklyTests));
  localStorage.setItem('smart_kids_wrong_words_global', JSON.stringify(state.globalWrongWords));
}

// Get Today's Date String (handles simulated date)
function getTodayDateStr() {
  if (state.simulatedDate) return state.simulatedDate;
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// Initialize simulated date inputs
function initSimulatedDate() {
  const todayStr = getTodayDateStr();
  const datePicker = document.getElementById('sim-date-picker');
  if (datePicker) {
    datePicker.value = todayStr;
    datePicker.addEventListener('change', (e) => {
      state.simulatedDate = e.target.value;
      updateHomeUI();
      if (screens.parentDashboard.classList.contains('active')) {
        updateParentDashboardUI();
      }
    });
  }
}

// Screen Router Helper
function showScreen(screenId) {
  Object.keys(screens).forEach(key => {
    screens[key].classList.remove('active');
  });
  screens[screenId].classList.add('active');
  
  // Custom screen actions
  if (screenId === 'home') {
    updateHomeUI();
  }
}

// Event Listeners Setup
function setupEventListeners() {
  // Screen redirect/home links
  document.querySelectorAll('.btn-home-redirect').forEach(btn => {
    btn.addEventListener('click', () => {
      // Clear timers if any
      clearInterval(activeSession.timerInterval);
      showScreen('home');
    });
  });

  // Welcome Screen: Grade selector
  const gradeBtns = document.querySelectorAll('.grade-btn');
  gradeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      gradeBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // Welcome Screen: Submit Profile
  document.getElementById('btn-start-app').addEventListener('click', () => {
    const nameInput = document.getElementById('student-name').value.trim();
    if (!nameInput) {
      alert('이름을 입력해주세요!');
      return;
    }
    const activeGradeBtn = document.querySelector('.grade-btn.active');
    const selectedGrade = parseInt(activeGradeBtn.dataset.grade);

    state.user = { name: nameInput, grade: selectedGrade };
    saveToLocalStorage();
    showScreen('home');
  });

  // Home Screen: Start Study button
  document.getElementById('btn-start-learn').addEventListener('click', () => {
    startStudySession();
  });

  // Home Screen: Start Test button
  document.getElementById('btn-start-test').addEventListener('click', () => {
    startTestSession('daily');
  });

  // Home Screen: Start Weekly Test
  document.getElementById('btn-start-weekly').addEventListener('click', () => {
    const weeklyWords = getWeeklyWordsPool();
    if (weeklyWords.length < 5) {
      alert('복습할 수 있는 단어가 부족합니다. 먼저 몇 일 동안 일일 단어 공부를 진행해 주세요 (최소 5개 이상의 단어 공부 필요).');
      return;
    }
    startTestSession('weekly');
  });

  // Home Screen: Start LC Test
  document.getElementById('btn-start-lc').addEventListener('click', () => {
    startTestSession('lc');
  });

  // Home Screen: Start RC Test
  document.getElementById('btn-start-rc').addEventListener('click', () => {
    startTestSession('rc');
  });

  // Home Screen: Go to Parent Mode
  document.getElementById('btn-goto-parent').addEventListener('click', () => {
    activeSession.pinEntered = '';
    updatePinDots();
    showScreen('parentAuth');
  });

  // Home Screen: Go to Vocab List
  document.getElementById('btn-show-all-words').addEventListener('click', () => {
    const searchInput = document.getElementById('vocab-search-input');
    if (searchInput) searchInput.value = ''; // clear search field
    showScreen('vocabList');
    renderVocabList();
  });

  // Vocab Screen: Realtime Search
  const searchInput = document.getElementById('vocab-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      renderVocabList(e.target.value.trim());
    });
  }

  // Parent PIN auth keypad
  const keypadBtns = document.querySelectorAll('.keypad-btn');
  keypadBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const val = btn.textContent.trim();
      if (btn.classList.contains('keypad-clear')) {
        activeSession.pinEntered = activeSession.pinEntered.slice(0, -1);
      } else if (btn.classList.contains('keypad-close')) {
        // Handled by btn-home-redirect class
      } else if (val) {
        if (activeSession.pinEntered.length < 4) {
          activeSession.pinEntered += val;
        }
      }
      
      updatePinDots();

      if (activeSession.pinEntered.length === 4) {
        setTimeout(() => {
          if (activeSession.pinEntered === state.parentPin) {
            showScreen('parentDashboard');
            updateParentDashboardUI();
          } else {
            alert('비밀번호가 올바르지 않습니다! 다시 시도해 주세요.');
            activeSession.pinEntered = '';
            updatePinDots();
          }
        }, 200);
      }
    });
  });

  // Study: Card flipping
  const flashcard = document.getElementById('flashcard');
  flashcard.addEventListener('click', () => {
    flashcard.classList.toggle('flipped');
  });

  // Study: TTS speaker
  document.getElementById('btn-study-tts').addEventListener('click', (e) => {
    e.stopPropagation(); // prevent flipping when clicking TTS icon
    const englishWord = activeSession.dailyWords[activeSession.currentWordIndex].word;
    speakWord(englishWord);
  });

  // Study: Prev word button
  document.getElementById('btn-prev-word').addEventListener('click', () => {
    if (activeSession.currentWordIndex > 0) {
      activeSession.currentWordIndex--;
      showWordAtCurrentIndex();
    }
  });

  // Study: Next word button
  document.getElementById('btn-next-word').addEventListener('click', () => {
    if (activeSession.currentWordIndex < activeSession.dailyWords.length - 1) {
      activeSession.currentWordIndex++;
      showWordAtCurrentIndex();
    } else {
      // Completed Study!
      completeStudySession();
    }
  });

  // Quiz TTS speaker
  document.getElementById('btn-quiz-tts').addEventListener('click', () => {
    const englishWord = activeSession.testWords[activeSession.testIndex].word;
    speakWord(englishWord);
  });

  // Result confirm
  document.getElementById('btn-result-confirm').addEventListener('click', () => {
    showScreen('home');
  });

  // Grade/Level Selector Switcher (Parent Only)
  const parentGradeSelect = document.getElementById('parent-grade-select');
  if (parentGradeSelect) {
    parentGradeSelect.addEventListener('change', (e) => {
      const newGrade = parseInt(e.target.value);
      state.user.grade = newGrade;
      saveToLocalStorage();
      
      const todayStr = getTodayDateStr();
      if (!state.dailyData[todayStr] || !state.dailyData[todayStr].studied) {
        state.dailyData[todayStr] = {
          words: selectDailyWords(todayStr, newGrade),
          studied: false,
          testCompleted: false,
          testScore: 0,
          wrongWords: []
        };
        saveToLocalStorage();
      }
      updateParentDashboardUI();
      updateHomeUI();
    });
  }

  // Parent Panel Tools: Reset
  document.getElementById('btn-parent-reset').addEventListener('click', () => {
    if (confirm('정말로 모든 학습 진도와 성적 데이터를 초기화하시겠습니까? 이름과 학년 설정도 삭제됩니다.')) {
      localStorage.clear();
      state.user = null;
      state.parentPin = '1111';
      state.dailyData = {};
      state.weeklyTests = [];
      state.globalWrongWords = {};
      state.simulatedDate = null;
      alert('초기화되었습니다.');
      showScreen('profile');
    }
  });

  // Parent Panel Tools: Mock Data Fill
  document.getElementById('btn-parent-mock-data').addEventListener('click', () => {
    generateMockData();
    alert('최근 7일 간의 학습 및 성적 가상 데이터가 생성되었습니다.');
    updateParentDashboardUI();
    updateHomeUI();
  });

  // Parent Panel Tools: Change PIN
  document.getElementById('btn-parent-change-pin').addEventListener('click', () => {
    const newPin = prompt('새로운 4자리 부모님 PIN 비밀번호를 입력해주세요:', state.parentPin);
    if (newPin) {
      if (/^\d{4}$/.test(newPin)) {
        state.parentPin = newPin;
        saveToLocalStorage();
        alert('부모 비밀번호가 성공적으로 변경되었습니다.');
      } else {
        alert('비밀번호는 반드시 숫자 4자리여야 합니다.');
      }
    }
  });
}

// Speak text using SpeechSynthesis
function speakWord(text) {
  if ('speechSynthesis' in window) {
    // Cancel any ongoing speeches
    window.speechSynthesis.cancel();
    
    // Custom replacements for special words if any
    const cleanText = text.replace('_color', '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'en-US';
    utterance.rate = 0.85; // slightly slower for kids
    window.speechSynthesis.speak(utterance);
  }
}

// Update Pin dots UI
function updatePinDots() {
  const dots = document.querySelectorAll('.pin-dot');
  dots.forEach((dot, index) => {
    if (index < activeSession.pinEntered.length) {
      dot.classList.add('filled');
    } else {
      dot.classList.remove('filled');
    }
  });
}

// --- Home Screen Logics ---
function updateHomeUI() {
  if (!state.user) return;
  
  // Greeting
  document.getElementById('user-greeting').textContent = `안녕, ${state.user.name}! 👋`;
  document.getElementById('user-badge').textContent = `초등 ${state.user.grade}학년`;
  document.getElementById('user-avatar-emoji').textContent = state.user.grade === 3 ? '🎒' : '🎓';

  const todayStr = getTodayDateStr();
  
  // Prepare daily data structure if doesn't exist
  if (!state.dailyData[todayStr]) {
    state.dailyData[todayStr] = {
      words: selectDailyWords(todayStr, state.user.grade),
      studied: false,
      testCompleted: false,
      testScore: 0,
      wrongWords: []
    };
    saveToLocalStorage();
  }

  const todayProgress = state.dailyData[todayStr];
  
  // Update Action Cards Status
  const statusLearn = document.getElementById('status-learn');
  const btnStartLearn = document.getElementById('btn-start-learn');
  if (todayProgress.studied) {
    statusLearn.innerHTML = '완료! 🌟';
    statusLearn.style.color = 'var(--success-color)';
    btnStartLearn.textContent = '다시 복습';
  } else {
    statusLearn.innerHTML = '미완료 📖';
    statusLearn.style.color = 'var(--primary-color)';
    btnStartLearn.textContent = '공부 시작';
  }

  const cardActionTest = document.getElementById('card-action-test');
  const statusTest = document.getElementById('status-test');
  const btnStartTest = document.getElementById('btn-start-test');
  
  if (todayProgress.studied) {
    cardActionTest.classList.remove('locked');
    btnStartTest.disabled = false;
    if (todayProgress.testCompleted) {
      statusTest.innerHTML = `완료 (${todayProgress.testScore}점) 🎉`;
      statusTest.style.color = 'var(--success-color)';
      btnStartTest.textContent = '다시 보기';
    } else {
      statusTest.innerHTML = '도전 가능 ✏️';
      statusTest.style.color = 'var(--secondary-color)';
      btnStartTest.textContent = '시험 시작';
    }
  } else {
    cardActionTest.classList.add('locked');
    btnStartTest.disabled = true;
    statusTest.innerHTML = '잠김 🔒 (공부 먼저 완료)';
    statusTest.style.color = 'var(--text-medium)';
    btnStartTest.textContent = '시험 시작';
  }

  // Update Weekly Test Stats
  const weeklyPool = getWeeklyWordsPool();
  document.getElementById('status-weekly-words').textContent = `복습할 단어: ${weeklyPool.length}개`;

  // Update stats row
  const streak = calculateStreak();
  document.getElementById('stat-streak').textContent = `${streak}일`;
  
  const totalLearned = Object.values(state.dailyData).filter(d => d.studied).length * 10;
  document.getElementById('stat-words-learned').textContent = `${totalLearned}개`;

  const scores = Object.values(state.dailyData).filter(d => d.testCompleted).map(d => d.testScore);
  const avgScore = scores.length > 0 ? Math.round(scores.reduce((a,b) => a+b, 0) / scores.length) : 0;
  document.getElementById('stat-avg-score').textContent = `${avgScore}점`;
}

// Select 10 words deterministically or randomly for a date
function selectDailyWords(dateStr, grade) {
  const wordPool = grade === 3 ? WORDS_GRADE3 : WORDS_GRADE6;
  
  // Use a seed based on the dateStr to make it stable
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = dateStr.charCodeAt(i) + ((hash << 5) - hash);
  }
  
  // Shuffle pool pseudo-randomly based on hash
  const shuffled = [...wordPool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const seed = Math.abs((hash + i) * 16807) % 2147483647;
    const j = seed % (i + 1);
    const temp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = temp;
  }
  
  // Select first 10
  return shuffled.slice(0, 10).map(w => w.id);
}

// Get the pool of words studied in the last 7 days (including today)
function getWeeklyWordsPool() {
  if (!state.user) return [];
  const today = new Date(getTodayDateStr());
  const words = [];
  
  // Collect from last 7 calendar days
  for (let i = 0; i < 7; i++) {
    const checkDate = new Date(today);
    checkDate.setDate(today.getDate() - i);
    const yyyy = checkDate.getFullYear();
    const mm = String(checkDate.getMonth() + 1).padStart(2, '0');
    const dd = String(checkDate.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}-${mm}-${dd}`;
    
    if (state.dailyData[dateKey] && state.dailyData[dateKey].studied) {
      words.push(...state.dailyData[dateKey].words);
    }
  }
  
  // deduplicate
  return [...new Set(words)];
}

// Calculate streak of consecutive study days
function calculateStreak() {
  const datesStudied = Object.keys(state.dailyData)
    .filter(dateKey => state.dailyData[dateKey].studied)
    .sort((a, b) => new Date(b) - new Date(a)); // desc

  if (datesStudied.length === 0) return 0;
  
  const todayStr = getTodayDateStr();
  const yesterdayStr = getYesterdayDateStr(todayStr);
  
  // If the last studied day is neither today nor yesterday, streak is broken
  if (datesStudied[0] !== todayStr && datesStudied[0] !== yesterdayStr) {
    return 0;
  }
  
  let streak = 1;
  let currentDate = new Date(datesStudied[0]);
  
  for (let i = 1; i < datesStudied.length; i++) {
    const nextDate = new Date(datesStudied[i]);
    const diffTime = Math.abs(currentDate - nextDate);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 1) {
      streak++;
      currentDate = nextDate;
    } else if (diffDays > 1) {
      break; // broken
    }
  }
  
  return streak;
}

function getYesterdayDateStr(dateStr) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() - 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// --- Study Mode Logics ---
function startStudySession() {
  const todayStr = getTodayDateStr();
  const wordIds = state.dailyData[todayStr].words;
  const wordPool = state.user.grade === 3 ? WORDS_GRADE3 : WORDS_GRADE6;
  
  activeSession.dailyWords = wordIds.map(id => wordPool.find(w => w.id === id)).filter(Boolean);
  activeSession.currentWordIndex = 0;
  
  showScreen('study');
  showWordAtCurrentIndex();
}

function showWordAtCurrentIndex() {
  const word = activeSession.dailyWords[activeSession.currentWordIndex];
  if (!word) return;

  const flashcard = document.getElementById('flashcard');
  flashcard.classList.remove('flipped'); // Reset to front face
  
  // Front face elements
  document.getElementById('card-word-emoji').textContent = word.emoji;
  document.getElementById('card-word-english').textContent = word.word.replace('_color', '');
  
  // Back face elements
  document.getElementById('card-word-meaning').textContent = word.meaning;
  document.getElementById('card-word-example-en').textContent = word.example;
  
  // Basic mock translation for examples to make it look premium
  const translationMap = {
    "I eat an apple every day.": "나는 매일 사과를 먹는다.",
    "The monkey likes banana.": "원숭이는 바나나를 좋아한다.",
    "Orange juice is sweet.": "오렌지 주스는 달콤하다.",
    "These grapes are purple.": "이 포도들은 보라색이다.",
    "I love strawberry jam.": "나는 딸기잼을 정말 좋아한다.",
    "Watermelon is cool and sweet.": "수박은 시원하고 달콤하다.",
    "My dog is very cute.": "내 강아지는 정말 귀엽다.",
    "The cat is sleeping.": "고양이가 자고 있다.",
    "A bird is singing.": "새가 노래하고 있다.",
    "The fish swims in water.": "물고기가 물속에서 수영한다.",
    "The rabbit has long ears.": "토끼는 귀가 길다.",
    "The bear is big and brown.": "곰은 크고 갈색이다.",
    "The elephant has a long nose.": "코끼리는 코가 길다.",
    "The lion is the king.": "사자는 왕이다.",
    "The tiger has stripes.": "호랑이는 줄무늬가 있다.",
    "The rose is red.": "장미는 빨갛다.",
    "The sky is blue.": "하늘은 파랗다.",
    "Grass is green.": "잔디는 초록색이다.",
    "The sun is yellow.": "태양은 노랗다.",
    "Snow is white.": "눈은 하얗다.",
    "The night is dark and black.": "밤은 어둡고 검다.",
    "The flower is pink.": "꽃은 분홍색이다.",
    "The grapes are purple.": "포도는 보라색이다.",
    "The pumpkin is orange.": "호박은 주황색이다.",
    "I go to school every day.": "나는 매일 학교에 간다.",
    "I read a book.": "나는 책을 읽는다.",
    "I write with a pencil.": "나는 연필로 글을 쓴다.",
    "I use an eraser to fix mistakes.": "나는 실수를 고치려고 지우개를 쓴다.",
    "I measure with a ruler.": "나는 자로 길이를 잰다.",
    "My bag is heavy today.": "내 가방이 오늘 무겁다.",
    "I study at my desk.": "나는 내 책상에서 공부한다.",
    "Sit on the chair.": "의자에 앉아라.",
    "We learn in the classroom.": "우리는 교실에서 배운다.",
    "My teacher is very kind.": "우리 선생님은 아주 친절하시다.",
    "She is my best friend.": "그녀는 내 가장 친한 친구다.",
    "My mother cooks well.": "우리 엄마는 요리를 잘하신다.",
    "My father is tall.": "우리 아빠는 키가 크시다.",
    "My sister is younger.": "내 여동생은 나보다 어리다.",
    "My brother plays soccer.": "내 남동생은 축구를 한다.",
    "I love my family.": "나는 나의 가족을 사랑한다.",
    "We live in a big house.": "우리는 큰 집에 산다.",
    "My room is clean.": "내 방은 깨끗하다.",
    "Mom cooks in the kitchen.": "엄마는 부엌에서 요리하신다.",
    "I brush my teeth in the bathroom.": "나는 욕실에서 양치를 한다.",
    "Please close the door.": "문을 닫아주세요.",
    "Open the window please.": "창문을 열어주세요.",
    "We eat at the table.": "우리는 탁자에서 음식을 먹는다.",
    "The cat sleeps on the sofa.": "고양이가 소파 위에서 잔다.",
    "I sleep in my bed.": "나는 침대에서 잔다.",
    "The clock shows eight.": "시계가 8시를 나타낸다.",
    "I am happy today.": "나는 오늘 행복하다.",
    "She is sad because she lost.": "그녀는 져서 슬프다.",
    "He is angry at the noise.": "그는 소음 때문에 화가 났다.",
    "I am hungry now.": "나는 지금 배고프다.",
    "I am tired after school.": "나는 방과 후에 피곤하다.",
    "The elephant is big.": "코끼리는 크다.",
    "The mouse is small.": "쥐는 작다.",
    "The giraffe is tall.": "기린은 키가 크다.",
    "The turtle is short.": "거북이는 키가 작다.",
    "The cheetah is fast.": "치타는 빠르다.",
    "The turtle is slow.": "거북이는 느리다.",
    "The soup is hot.": "스프가 뜨겁다.",
    "Ice cream is cold.": "아이스크림은 차갑다.",
    "Today is sunny and bright.": "오늘은 화창하고 맑다.",
    "It is a rainy day.": "비가 오는 날이다.",
    "We play in the snowy yard.": "우리는 눈 내린 마당에서 논다.",
    "It is very windy outside.": "밖은 바람이 많이 분다.",
    "Flowers bloom in spring.": "봄에는 꽃이 피어난다.",
    "Summer is hot and fun.": "여름은 덥고 재밌다.",
    "Leaves fall in autumn.": "가을에는 낙엽이 떨어진다.",
    "We build snowmen in winter.": "우리는 겨울에 눈사람을 만든다.",
    "School starts on Monday.": "월요일에 학교가 시작한다.",
    "We have art on Tuesday.": "우리는 화요일에 미술 시간이 있다.",
    "Wednesday is the middle of the week.": "수요일은 한 주의 중간이다.",
    "We swim on Thursday.": "우리는 목요일에 수영을 한다.",
    "Friday is my favorite day.": "금요일은 내가 제일 좋아하는 날이다.",
    "I play on Saturday.": "나는 토요일에 논다.",
    "We rest on Sunday.": "우리는 일요일에 쉰다.",
    "I have one dog.": "나는 개 한 마리가 있다.",
    "I have two cats.": "나는 고양이 두 마리가 있다.",
    "There are three birds.": "새 세 마리가 있다.",
    "I have four pencils.": "나는 연필 네 자루가 있다.",
    "She has five books.": "그녀는 책 다섯 권을 갖고 있다.",
    "There are six eggs.": "계란 여섯 개가 있다.",
    "The week has seven days.": "일주일은 7일이다.",
    "I have eight crayons.": "나는 크레파스 여덟 개가 있다.",
    "There are nine players.": "선수 아홉 명이 있다.",
    "I scored ten points.": "나는 10점을 얻었다.",
    "I run in the park.": "나는 공원에서 달린다.",
    "I can jump very high.": "나는 매우 높이 뛸 수 있다.",
    "I swim in the pool.": "나는 수영장에서 수영을 한다.",
    "We sing songs together.": "우리는 함께 노래를 부른다.",
    "She dances beautifully.": "그녀는 아름답게 춤을 춘다.",
    "I draw a picture.": "나는 그림을 그린다.",
    "I read a storybook.": "나는 동화책을 읽는다.",
    "She writes her name.": "그녀는 자신의 이름을 쓴다.",
    "I eat rice for lunch.": "나는 점심으로 밥을 먹는다.",
    "I drink milk every morning.": "나는 매일 아침 우유를 마신다.",
    "We play soccer after school.": "우리는 방과 후에 축구를 한다.",
    "I sleep at ten o'clock.": "나는 10시에 잔다.",
    "We play in the park.": "우리는 공원에서 논다.",
    "We buy food at the store.": "우리는 가게에서 음식을 산다.",
    "The doctor works at the hospital.": "의사는 병원에서 일한다.",
    "I borrow books from the library.": "나는 도서관에서 책을 빌린다.",
    "I take the bus to school.": "나는 버스를 타고 등교한다.",
    "My dad drives a car.": "우리 아빠는 자동차를 운전하신다.",
    "We travel by train.": "우리는 기차를 타고 여행한다.",
    "The plane flies in the sky.": "비행기가 하늘을 난다.",
    "I ride my bicycle.": "나는 자전거를 탄다.",
    "We sail in a boat.": "우리는 배를 타고 항해한다.",
    "I wear a hat on my head.": "나는 내 머리에 모자를 쓴다.",
    "I see with my eyes.": "나는 내 눈으로 본다.",
    "I smell with my nose.": "나는 내 코로 냄새를 맡는다.",
    "I eat with my mouth.": "나는 내 입으로 먹는다.",
    "I hear with my ears.": "나는 내 귀로 듣는다.",
    "I wave my hand.": "나는 손을 흔든다.",
    "I walk with my feet.": "나는 내 발로 걷는다.",
    "I lift with my arm.": "나는 팔로 무언가를 들어올린다.",
    "I kick with my leg.": "나는 다리로 찬다.",
    "She has long hair.": "그녀는 긴 머리카락을 가졌다.",
    "I eat bread for breakfast.": "나는 아침으로 빵을 먹는다.",
    "We eat rice for lunch.": "우리는 점심으로 밥을 먹는다.",
    "She boils an egg.": "그녀는 계란을 삶는다.",
    "I drink milk every day.": "나는 매일 우유를 마신다.",
    "Drink water every day.": "매일 물을 마셔라.",
    "I drink orange juice.": "나는 오렌지 주스를 마신다.",
    "We eat cake on birthdays.": "우리는 생일에 케이크를 먹는다.",
    "Mom bakes cookies.": "엄마는 쿠키를 굽는다.",
    "Pizza is my favorite food.": "피자는 내가 가장 좋아하는 음식이다.",
    "I eat fried chicken.": "나는 프라이드 치킨을 먹는다.",
    "Good morning everyone!": "여러분 좋은 아침입니다!",
    "We play in the afternoon.": "우리는 오후에 논다.",
    "We eat dinner in the evening.": "우리는 저녁에 식사를 한다.",
    "Stars shine at night.": "밤에는 별들이 반짝인다.",
    "Today is my birthday.": "오늘은 내 생일이다.",
    "Tomorrow we have a test.": "내일 우리는 시험이 있다.",
    "Yesterday was sunny.": "어제는 맑았다.",
    "I am eating now.": "나는 지금 먹고 있다.",
    "Come here please.": "이리로 오세요.",
    "The cat is there.": "고양이는 저기 있다.",
    "Yes, I understand.": "네, 이해합니다.",
    "No, thank you.": "아니요, 괜찮습니다.",
    "Please help me.": "저를 도와주세요.",
    "Thank you for your help.": "도와주셔서 감사합니다.",
    "Sorry, I was late.": "늦어서 미안합니다.",
    "Hello, nice to meet you.": "안녕하세요, 만나서 반갑장.",
    "Goodbye, see you tomorrow.": "잘 가, 내일 만나자.",
    "I love my family.": "나는 내 가족을 사랑한다.",
    "I like ice cream.": "나는 아이스크림을 좋아한다.",
    "I want a new toy.": "나는 새 장난감을 갖고 싶다.",
    "The sun is very bright.": "태양은 매우 눈부시다.",
    "The moon shines at night.": "밤에는 달이 빛난다.",
    "I see many stars.": "나는 많은 별들을 본다.",
    "White clouds float in the sky.": "하얀 구름이 하늘에 떠 있다.",
    "The rain falls on the ground.": "비가 땅에 내린다.",
    "Snow is white and cold.": "눈은 하얗고 차갑다.",
    "The flower smells nice.": "꽃 냄새가 좋다.",
    "The tree is very tall.": "나무는 매우 키가 크다.",
    "The grass is green.": "잔디는 초록색이다.",
    "The mountain is high.": "산은 높다.",
    "Fish swim in the river.": "물고기가 강에서 수영한다.",
    "The sea is very deep.": "바다는 매우 깊다.",
    "The sky is blue today.": "오늘 하늘은 파랗다.",
    "We live on the earth.": "우리는 지구에 산다.",
    "I play soccer with friends.": "나는 친구들과 축구를 한다.",
    "Basketball is exciting.": "농구는 흥미진진하다.",
    "I watch baseball on TV.": "나는 TV로 야구를 본다.",
    "She plays tennis well.": "그녀는 테니스를 잘 친다.",
    "I love music class.": "나는 음악 수업을 좋아한다.",
    "I practice piano every day.": "나는 매일 피아노 연습을 한다.",
    "He plays the guitar.": "그는 기타를 연주한다.",
    "Art class is fun.": "미술 수업은 재밌다.",
    "Math is interesting.": "수학은 흥미롭다.",
    "Science experiments are cool.": "과학 실험은 대단하다.",
    "I study English every day.": "나는 매일 영어를 공부한다.",
    "You did a good job!": "잘 해냈어!",
    "That was a bad idea.": "그건 나쁜 생각이었어.",
    "I have a new pencil.": "나는 새 연필이 있다.",
    "This is an old book.": "이것은 오래된 책이다.",
    "Keep your room clean.": "방을 깨끗이 유지해라.",
    "The floor is dirty.": "바닥이 더럽다.",
    "The cup is full of water.": "컵에 물이 가득 차 있다.",
    "The bottle is empty.": "병이 비어 있다.",
    "Please open the door.": "문을 열어주세요.",
    "Please close the window.": "창문을 닫아주세요.",
    "The bird flies up.": "새가 위로 날아간다.",
    "The ball falls down.": "공이 아래로 떨어진다.",
    "The cat is in the box.": "고양이는 상자 안에 있다.",
    "Please go out.": "밖으로 나가주세요.",
    "The book is on the desk.": "책은 책상 위에 있다.",
    "The cat is under the table.": "고양이는 테이블 밑에 있다.",
    "She sits next to me.": "그녀는 내 옆에 앉는다.",
    "The flower is beautiful.": "그 꽃은 아름답다.",
    "He is very strong.": "그는 힘이 아주 세다.",
    "My teacher is very kind.": "선생님은 매우 친절하시다.",
    "She is a smart student.": "그녀는 똑똑한 학생이다.",
    "The clown is funny.": "광대는 재밌다.",
    "The hero is brave.": "그 영웅은 용감하다.",
    "Be careful on the road.": "길에서 조심해라.",
    "Please be quiet in class.": "수업 시간에 조용히 해라."
  };
  
  document.getElementById('card-word-example-ko').textContent = translationMap[word.example] || '예문 해석 준비중';

  // Progress Bar & Info
  const total = activeSession.dailyWords.length;
  const current = activeSession.currentWordIndex + 1;
  const progressPercent = (current / total) * 100;
  
  document.getElementById('study-progress-bar').style.width = `${progressPercent}%`;
  document.getElementById('study-progress-text').textContent = `${current} / ${total}`;

  // Prev / Next button states
  const btnPrev = document.getElementById('btn-prev-word');
  const btnNext = document.getElementById('btn-next-word');
  
  btnPrev.disabled = activeSession.currentWordIndex === 0;
  
  if (activeSession.currentWordIndex === total - 1) {
    btnNext.innerHTML = '공부 끝내기 ✔️';
  } else {
    btnNext.innerHTML = '다음 단어 ▶️';
  }
  
  // Proactively speak word on load
  speakWord(word.word);
}

function completeStudySession() {
  const todayStr = getTodayDateStr();
  state.dailyData[todayStr].studied = true;
  saveToLocalStorage();
  
  playFeedbackSound('success');
  alert('오늘 공부를 멋지게 마쳤습니다! 이제 2단계인 단어 시험을 볼 수 있어요.');
  showScreen('home');
}

// --- Test Mode Logics (Daily, Weekly, LC, RC) ---
function startTestSession(mode = 'daily') {
  activeSession.testMode = mode;
  activeSession.isWeeklyTest = (mode === 'weekly');
  const wordPool = state.user.grade === 3 ? WORDS_GRADE3 : WORDS_GRADE6;
  
  const badge = document.getElementById('test-type-badge');
  
  if (mode === 'weekly') {
    const weeklyIds = getWeeklyWordsPool();
    const shuffledIds = weeklyIds.sort(() => 0.5 - Math.random());
    const testIds = shuffledIds.slice(0, 20); 
    activeSession.testWords = testIds.map(id => wordPool.find(w => w.id === id)).filter(Boolean);
    badge.textContent = '주간 복습 시험';
    badge.style.background = 'var(--success-light)';
    badge.style.color = 'var(--success-color)';
  } else if (mode === 'lc') {
    // Select 10 random words for listening practice
    const shuffled = [...wordPool].sort(() => 0.5 - Math.random());
    activeSession.testWords = shuffled.slice(0, 10);
    badge.textContent = 'LC 영어 듣기 평가';
    badge.style.background = 'var(--primary-light)';
    badge.style.color = 'var(--primary-color)';
  } else if (mode === 'rc') {
    // Select 10 random words for reading practice
    const shuffled = [...wordPool].sort(() => 0.5 - Math.random());
    activeSession.testWords = shuffled.slice(0, 10);
    badge.textContent = 'RC 영어 읽기 평가';
    badge.style.background = 'var(--secondary-light)';
    badge.style.color = 'var(--secondary-color)';
  } else {
    // Daily test: today's 10 words
    const todayStr = getTodayDateStr();
    const todayIds = state.dailyData[todayStr].words;
    activeSession.testWords = todayIds.map(id => wordPool.find(w => w.id === id)).filter(Boolean);
    badge.textContent = '일일 단어 시험';
    badge.style.background = 'var(--secondary-light)';
    badge.style.color = 'var(--secondary-color)';
  }
  
  if (activeSession.testWords.length === 0) {
    alert('시험을 진행할 단어가 없습니다.');
    showScreen('home');
    return;
  }
  
  activeSession.testIndex = 0;
  activeSession.testScore = 0;
  activeSession.testWrongWords = [];
  activeSession.testStartTime = new Date();
  
  showScreen('test');
  startTestTimer();
  loadTestQuestion();
}

function startTestTimer() {
  const timerLabel = document.getElementById('test-timer');
  clearInterval(activeSession.timerInterval);
  
  activeSession.timerInterval = setInterval(() => {
    const elapsed = Math.floor((new Date() - activeSession.testStartTime) / 1000);
    const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const ss = String(elapsed % 60).padStart(2, '0');
    timerLabel.textContent = `${mm}:${ss}`;
  }, 1000);
}

function loadTestQuestion() {
  const word = activeSession.testWords[activeSession.testIndex];
  if (!word) return;
  
  // Progress Bar & Info
  const total = activeSession.testWords.length;
  const current = activeSession.testIndex + 1;
  const progressPercent = (current / total) * 100;
  
  document.getElementById('test-progress-bar').style.width = `${progressPercent}%`;
  document.getElementById('test-progress-text').textContent = `${current} / ${total}`;
  
  const questionEmoji = document.getElementById('quiz-question-emoji');
  const questionWord = document.getElementById('quiz-question-word');
  const quizTtsBtn = document.getElementById('btn-quiz-tts');
  
  // Generate 4 choices
  const choices = generateChoices(word);
  const optionsList = document.getElementById('quiz-options-list');
  optionsList.innerHTML = '';
  
  if (activeSession.testMode === 'lc') {
    // LC: Hide spelling, show headphone emoji, listen to audio
    questionEmoji.textContent = '🎧';
    questionWord.textContent = '소리를 잘 들어보세요!';
    quizTtsBtn.style.display = 'inline-flex';
    
    // Options are English spellings
    choices.forEach((choice, index) => {
      const btn = document.createElement('button');
      btn.className = 'option-btn ripple';
      btn.innerHTML = `${index + 1}. ${choice.word.replace('_color', '')}`;
      btn.addEventListener('click', () => submitAnswer(choice.id === word.id, choice.word));
      optionsList.appendChild(btn);
    });
    
    // Automatically play sound
    speakWord(word.word);
    
  } else if (activeSession.testMode === 'rc') {
    // RC: Show sentence with blank, do not play audio automatically
    questionEmoji.textContent = '📝';
    
    // Replace target word in example sentence with blank
    const rawWord = word.word.replace('_color', '');
    const regex = new RegExp(`\\b${rawWord}\\w*\\b`, 'gi');
    const blankSentence = word.example.replace(regex, '_______');
    
    questionWord.textContent = blankSentence;
    questionWord.style.fontSize = '1.4rem'; // make sentence readable
    quizTtsBtn.style.display = 'none'; // hide audio in reading test
    
    // Options are English spellings
    choices.forEach((choice, index) => {
      const btn = document.createElement('button');
      btn.className = 'option-btn ripple';
      btn.innerHTML = `${index + 1}. ${choice.word.replace('_color', '')} (${choice.meaning})`;
      btn.addEventListener('click', () => submitAnswer(choice.id === word.id, choice.word));
      optionsList.appendChild(btn);
    });
    
  } else {
    // Normal / Weekly: English word, Korean meaning choices
    questionEmoji.textContent = word.emoji;
    questionWord.textContent = word.word.replace('_color', '');
    questionWord.style.fontSize = '2.6rem'; // reset size
    quizTtsBtn.style.display = 'inline-flex';
    
    choices.forEach((choice, index) => {
      const btn = document.createElement('button');
      btn.className = 'option-btn ripple';
      btn.innerHTML = `${index + 1}. ${choice.meaning}`;
      btn.addEventListener('click', () => submitAnswer(choice.id === word.id, choice.meaning));
      optionsList.appendChild(btn);
    });
    
    // Automatically play sound
    speakWord(word.word);
  }
}

// Generate multiple choices helper
function generateChoices(correctWord) {
  const grade = state.user.grade;
  const wordPool = grade === 3 ? WORDS_GRADE3 : WORDS_GRADE6;
  
  // Filter out the correct word
  const wrongPool = wordPool.filter(w => w.id !== correctWord.id);
  
  // Shuffle wrong pool and pick 3
  const shuffledWrong = wrongPool.sort(() => 0.5 - Math.random());
  const wrongChoices = shuffledWrong.slice(0, 3);
  
  // Combine correct and wrong choices, then shuffle them together
  const allChoices = [correctWord, ...wrongChoices];
  return allChoices.sort(() => 0.5 - Math.random());
}

// Handle selected answer
function submitAnswer(isCorrect, chosenMeaning) {
  const currentWord = activeSession.testWords[activeSession.testIndex];
  
  const correctOverlay = document.getElementById('quiz-correct-overlay');
  const incorrectOverlay = document.getElementById('quiz-incorrect-overlay');
  const correctReveal = document.getElementById('correct-answer-reveal');
  
  if (isCorrect) {
    activeSession.testScore++;
    playFeedbackSound('correct');
    correctOverlay.style.display = 'flex';
    setTimeout(() => { correctOverlay.style.display = 'none'; proceedTest(); }, 900);
  } else {
    activeSession.testWrongWords.push(currentWord);
    playFeedbackSound('incorrect');
    correctReveal.textContent = `${currentWord.word.replace('_color', '')} (${currentWord.meaning})`;
    incorrectOverlay.style.display = 'flex';
    setTimeout(() => { incorrectOverlay.style.display = 'none'; proceedTest(); }, 1800);
  }
}

function proceedTest() {
  activeSession.testIndex++;
  if (activeSession.testIndex < activeSession.testWords.length) {
    loadTestQuestion();
  } else {
    // End of Test
    endTestSession();
  }
}

function endTestSession() {
  clearInterval(activeSession.timerInterval);
  const finalScorePercent = Math.round((activeSession.testScore / activeSession.testWords.length) * 100);
  const todayStr = getTodayDateStr();
  
  if (activeSession.testMode === 'weekly') {
    // Weekly test results
    state.weeklyTests.push({
      date: todayStr,
      score: finalScorePercent,
      total: activeSession.testWords.length
    });
  } else if (activeSession.testMode === 'lc') {
    state.dailyData[todayStr].lcCompleted = true;
    state.dailyData[todayStr].lcScore = finalScorePercent;
  } else if (activeSession.testMode === 'rc') {
    state.dailyData[todayStr].rcCompleted = true;
    state.dailyData[todayStr].rcScore = finalScorePercent;
  } else {
    // Daily test results
    state.dailyData[todayStr].testCompleted = true;
    state.dailyData[todayStr].testScore = finalScorePercent;
    state.dailyData[todayStr].wrongWords = activeSession.testWrongWords.map(w => w.id);
  }
  
  // Add to global wrong words tracker for parents
  activeSession.testWrongWords.forEach(w => {
    state.globalWrongWords[w.id] = (state.globalWrongWords[w.id] || 0) + 1;
  });
  
  saveToLocalStorage();
  playFeedbackSound('success');
  
  // Show Results Screen
  showScreen('result');
  
  // Render results
  document.getElementById('result-score-num').textContent = finalScorePercent;
  
  // Stars setup
  const starsContainer = document.getElementById('result-stars');
  starsContainer.innerHTML = '';
  let starCount = 1;
  if (finalScorePercent >= 90) starCount = 3;
  else if (finalScorePercent >= 60) starCount = 2;
  
  for (let i = 0; i < 3; i++) {
    const star = document.createElement('i');
    star.textContent = i < starCount ? '⭐' : '☆';
    if (i < starCount) {
      star.className = 'active';
    }
    starsContainer.appendChild(star);
  }
  
  const titleEl = document.getElementById('result-title');
  if (finalScorePercent === 100) titleEl.textContent = '완벽해요! 백점만점! 💯';
  else if (finalScorePercent >= 80) titleEl.textContent = '아주 훌륭해요! 🌟';
  else if (finalScorePercent >= 50) titleEl.textContent = '참 잘했습니다! 👍';
  else titleEl.textContent = '조금만 더 힘내요! 💪';

  // Render wrong words review
  const wrongContainer = document.getElementById('wrong-words-review-container');
  const wrongList = document.getElementById('result-wrong-list');
  wrongList.innerHTML = '';
  
  if (activeSession.testWrongWords.length > 0) {
    wrongContainer.style.display = 'block';
    activeSession.testWrongWords.forEach(w => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="en">${w.word.replace('_color', '')}</span> <span class="ko">${w.meaning}</span>`;
      wrongList.appendChild(li);
    });
  } else {
    wrongContainer.style.display = 'none';
  }
}

function playFeedbackSound(type) {
  const sound = document.getElementById(`sound-${type}`);
  if (sound) {
    sound.currentTime = 0;
    sound.play().catch(e => console.log('Audio auto-play blocked by browser.'));
  }
}

// --- Parent Dashboard Logics ---
function updateParentDashboardUI() {
  if (!state.user) return;
  
  document.getElementById('parent-student-name').textContent = `${state.user.name}의 학습 현황 📊`;
  const parentGradeSelect = document.getElementById('parent-grade-select');
  if (parentGradeSelect) parentGradeSelect.value = state.user.grade;
  
  // Calculate summary metrics
  const streak = calculateStreak();
  document.getElementById('parent-metric-streak').textContent = `${streak}일`;
  
  const totalDays = Object.values(state.dailyData).filter(d => d.studied).length;
  document.getElementById('parent-metric-total-days').textContent = `${totalDays}일`;
  
  const scores = Object.values(state.dailyData).filter(d => d.testCompleted).map(d => d.testScore);
  const avgScore = scores.length > 0 ? Math.round(scores.reduce((a,b) => a+b, 0) / scores.length) : 0;
  document.getElementById('parent-metric-avg-score').textContent = `${avgScore}점`;

  const lastWeeklyScore = state.weeklyTests.length > 0 ? state.weeklyTests[state.weeklyTests.length - 1].score : 0;
  document.getElementById('parent-metric-weekly-score').textContent = `${lastWeeklyScore}점`;

  // Render Daily Progress Timeline (logs)
  const timeline = document.getElementById('parent-timeline');
  timeline.innerHTML = '';
  
  const sortedDates = Object.keys(state.dailyData).sort((a,b) => new Date(b) - new Date(a));
  
  if (sortedDates.length === 0) {
    timeline.innerHTML = '<div class="empty-state">아직 학습 기록이 없습니다.</div>';
  } else {
    sortedDates.forEach(dateStr => {
      const log = state.dailyData[dateStr];
      const item = document.createElement('div');
      
      let badgeClass = 'no-test';
      let scoreText = '시험 안 봄';
      
      if (log.testCompleted) {
        if (log.testScore >= 80) badgeClass = 'success';
        else if (log.testScore < 60) badgeClass = 'failed';
        else badgeClass = 'warning';
        
        scoreText = `${log.testScore}점`;
      }
      
      item.className = `timeline-item ${log.testCompleted && log.testScore < 60 ? 'failed' : ''}`;
      
      let statusDesc = '';
      if (log.studied) statusDesc += '📖 단어 공부 완료';
      if (log.testCompleted) statusDesc += ' | ✏️ 시험 완료';
      if (log.wrongWords.length > 0) statusDesc += ` (틀린단어 ${log.wrongWords.length}개)`;

      item.innerHTML = `
        <div class="timeline-date">${dateStr}</div>
        <div class="timeline-info">
          <div class="title">${statusDesc || '계획된 날짜'}</div>
          <div class="desc">${state.user.grade}학년 코스 공부</div>
        </div>
        <div class="timeline-score">${scoreText}</div>
      `;
      timeline.appendChild(item);
    });
  }

  // Render Troubled Words Table
  const tbody = document.getElementById('parent-troubled-tbody');
  tbody.innerHTML = '';
  
  const wrongWordIds = Object.keys(state.globalWrongWords).sort((a,b) => state.globalWrongWords[b] - state.globalWrongWords[a]);
  const wordPool = state.user.grade === 3 ? WORDS_GRADE3 : WORDS_GRADE6;
  
  if (wrongWordIds.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-center">틀린 단어가 아직 없습니다. 아주 훌륭해요!</td></tr>';
  } else {
    wrongWordIds.forEach(id => {
      const wordObj = wordPool.find(w => w.id === id);
      if (wordObj) {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${wordObj.word.replace('_color', '')}</strong></td>
          <td>${wordObj.meaning}</td>
          <td><span class="badge" style="background:#ffebee; color:#ff5a5f;">${state.globalWrongWords[id]}회</span></td>
          <td>
            <button class="btn-audio-table" onclick="speakWord('${wordObj.word}')">
              🔊 들려주기
            </button>
          </td>
        `;
        tbody.appendChild(tr);
      }
    });
  }
}

// Generate mock data for the parent monitoring review
function generateMockData() {
  const grade = state.user.grade || 3;
  const wordPool = grade === 3 ? WORDS_GRADE3 : WORDS_GRADE6;
  const today = new Date();
  
  state.dailyData = {};
  state.weeklyTests = [];
  state.globalWrongWords = {};

  // Generate 7 days of simulated history
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(today.getDate() - i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;
    
    // Choose 10 random words
    const shuffled = [...wordPool].sort(() => 0.5 - Math.random());
    const wordsSelected = shuffled.slice(0, 10).map(w => w.id);
    
    // Score varies between 60 to 100
    const testScore = [60, 70, 80, 90, 100][Math.floor(Math.random() * 5)];
    const wrongCount = 10 - (testScore / 10);
    const wrongWords = wordsSelected.slice(0, wrongCount);
    
    state.dailyData[dateStr] = {
      words: wordsSelected,
      studied: true,
      testCompleted: true,
      testScore: testScore,
      wrongWords: wrongWords
    };

    // Populate global wrong words counter
    wrongWords.forEach(wid => {
      state.globalWrongWords[wid] = (state.globalWrongWords[wid] || 0) + Math.floor(Math.random() * 2 + 1);
    });
  }

  // Weekly test mock
  const weekAgoStr = getYesterdayDateStr(getTodayDateStr());
  state.weeklyTests.push({
    date: weekAgoStr,
    score: 85,
    total: 20
  });

  saveToLocalStorage();
}

// Render entire vocabulary list for the selected grade
function renderVocabList(filter = '') {
  if (!state.user) return;
  
  const grade = state.user.grade;
  const wordPool = grade === 3 ? WORDS_GRADE3 : WORDS_GRADE6;
  
  document.getElementById('vocab-title-badge').textContent = `초등 ${grade}학년 전체 단어장 (${wordPool.length}개)`;
  
  const container = document.getElementById('vocab-words-list');
  container.innerHTML = '';
  
  const filtered = wordPool.filter(w => {
    const q = filter.toLowerCase();
    return w.word.toLowerCase().includes(q) || w.meaning.includes(q);
  });
  
  if (filtered.length === 0) {
    container.innerHTML = '<div class="empty-state">검색 결과가 없습니다.</div>';
    return;
  }
  
  filtered.forEach(word => {
    const item = document.createElement('div');
    item.className = 'vocab-item card-pop';
    item.innerHTML = `
      <div class="vocab-item-header">
        <span class="emoji">${word.emoji}</span>
        <div class="word-info">
          <span class="en">${word.word.replace('_color', '')}</span>
          <span class="ko">${word.meaning}</span>
        </div>
        <button class="btn-tts-vocab bubble-hover" onclick="speakWord('${word.word}')">
          🔊
        </button>
      </div>
      <div class="vocab-item-example">
        <span class="ex-en">${word.example}</span>
      </div>
    `;
    container.appendChild(item);
  });
}
