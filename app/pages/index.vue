<script setup>
import { ref, onMounted } from 'vue'
import {
  doc,
  getDoc,
  setDoc,
  increment,
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  serverTimestamp
} from 'firebase/firestore'

const { $db } = useNuxtApp()

const todayCount = ref(0)
const totalCount = ref(0)

const guestbookList = ref([])

const form = ref({
  nickname: '',
  message: ''
})

const isSubmitting = ref(false)

// 한국 시간 기준 날짜 반환
const getKSTDateString = () => {
  const now = new Date()
  const kstOffset = 9 * 60

  const utc = now.getTime() + (now.getTimezoneOffset() * 60000)
  const kstDate = new Date(utc + (kstOffset * 60000))

  const year = kstDate.getFullYear()
  const month = String(kstDate.getMonth() + 1).padStart(2, '0')
  const day = String(kstDate.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

// 방문자 카운터
const updateAndGetVisitorCount = async () => {
//   if (!$db) return

//   const todayStr = getKSTDateString()

//   const todayRef = doc($db, 'visitors', todayStr)
//   const totalRef = doc($db, 'visitors', 'total')

//   try {
//     await setDoc(todayRef, {
//       count: increment(1)
//     }, { merge: true })

//     const todaySnap = await getDoc(todayRef)

//     if (todaySnap.exists()) {
//       todayCount.value = todaySnap.data().count
//     }

//     await setDoc(totalRef, {
//       count: increment(1)
//     }, { merge: true })

//     const totalSnap = await getDoc(totalRef)

//     if (totalSnap.exists()) {
//       totalCount.value = totalSnap.data().count
//     }
//   } catch (error) {
//     console.error('방문자 카운터 업데이트 실패:', error)
//   }
}

// 방명록 불러오기
const fetchGuestbook = async () => {
  if (!$db) return

  try {
    const q = query(
      collection($db, 'guestbook'),
      orderBy('createdAt', 'desc')
    )

    const querySnapshot = await getDocs(q)

    guestbookList.value = querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }))
  } catch (error) {
    console.error('방명록 불러오기 실패:', error)
  }
}

// 방명록 작성
const addGuestbook = async () => {
  const nickname = form.value.nickname.trim()
  const message = form.value.message.trim()

  if (!nickname || !message) {
    alert('닉네임과 내용을 모두 입력해주세요!')
    return
  }

  if (!$db || isSubmitting.value) return

  isSubmitting.value = true

  try {
    await addDoc(collection($db, 'guestbook'), {
      nickname,
      message,
      createdAt: serverTimestamp()
    })

    form.value.nickname = ''
    form.value.message = ''

    await fetchGuestbook()
  } catch (error) {
    console.error('방명록 작성 실패:', error)
    alert('작성에 실패했습니다.')
  } finally {
    isSubmitting.value = false
  }
}

onMounted(() => {
  updateAndGetVisitorCount()
  fetchGuestbook()
})
</script>

<template>
  <div class="main">

    <!-- 사이드바 -->
    <aside>

      <!-- SNS -->
      <div class="social-media">
        <h5>Social</h5>

        <ul>
          <li>
            <a
              href="https://blog.naver.com/y0jxn_"
              target="_blank"
              rel="noopener noreferrer"
            >
              <img
                src="https://cdn.simpleicons.org/naver/03C75A"
                alt="Blog"
                class="icon"
              />
              <span>Blog</span>
            </a>
          </li>

          <li>
            <a
              href="https://x.com/ryuonni10"
              target="_blank"
              rel="noopener noreferrer"
            >
              <img
                src="https://cdn.simpleicons.org/x/000000"
                alt="X"
                class="icon"
              />
              <span>X</span>
            </a>
          </li>

          <li>
            <a
              href="https://www.pixiv.net/users/127049264"
              target="_blank"
              rel="noopener noreferrer"
            >
              <img
                src="https://cdn.simpleicons.org/pixiv/0096FA"
                alt="Pixiv"
                class="icon"
              />
              <span>Pixiv</span>
            </a>
          </li>

          <li>
            <a
              href="https://github.com/jy0xn10"
              target="_blank"
              rel="noopener noreferrer"
            >
              <img
                src="https://cdn.simpleicons.org/github/181717"
                alt="GitHub"
                class="icon"
              />
              <span>GitHub</span>
            </a>
          </li>
        </ul>
      </div>

      <!-- 방문자 카운터 -->
      <div class="visitor-counter">
        <span>TODAY {{ todayCount }} | TOTAL {{ totalCount }}</span>
      </div>

      <!-- 방명록 -->
      <div class="guestbook">
        <h5>방명록</h5>

        <div class="guestbook-list">
          <div
            v-for="item in guestbookList"
            :key="item.id"
            class="guestbook-item"
          >
            <div class="item-header">
              <span class="item-nick">
                {{ item.nickname }}
              </span>
            </div>

            <p class="item-msg">
              {{ item.message }}
            </p>
          </div>

          <div
            v-if="guestbookList.length === 0"
            class="no-guestbook"
          >
            첫 번째 방명록을 남겨주세요!
          </div>
        </div>

        <form
          @submit.prevent="addGuestbook"
          class="guestbook-form"
        >
          <input
            v-model="form.nickname"
            type="text"
            placeholder="닉네임"
            maxlength="20"
          />

          <textarea
            v-model="form.message"
            placeholder="방명록을 남겨주세요!"
            rows="2"
            maxlength="150"
          ></textarea>

          <button
            type="submit"
            :disabled="isSubmitting"
          >
            {{ isSubmitting ? '등록 중...' : '등록' }}
          </button>
        </form>
      </div>
    </aside>

    <!-- 메인 콘텐츠 -->
    <main class="content">
      <h1>Ryuon Space</h1>

      <span>
        안녕하세요! 저는 류온이라고 합니다.
        취미로 그림을 그리고 코딩을 하고 있어요.
        작년부터 진지하게 취미를 해오고 있는데 바빠서 자주는 못하네요.
        그래도 열심히 하려고 노력중입니다.
        가볍게 사이트 만들었으니 한번 둘러보다 가보세요!
      </span>

      <p>
        <strong>참고: 모바일에서는 UI가 깨질 수 있습니다.</strong>
      </p>
    </main>

  </div>
</template>

<style scoped>
.main {
  display: flex;
  flex: 1;

  width: 100%;
  padding: 10px;
  box-sizing: border-box;

  text-align: left;
}

/* 사이드바 */
.main aside {
  width: 35%;
  flex-shrink: 0;

  padding-right: 15px;
  border-right: 1px solid #eee;

  box-sizing: border-box;
}

/* 메인 콘텐츠 */
.main .content {
  flex: 1;
  min-width: 0;

  padding-left: 15px;
  text-align: left;
}

.content h1 {
  margin-top: 0;
  margin-bottom: 16px;
}

.content {
  color: #333;
  line-height: 1.7;
}

/* SNS */
.social-media h5 {
  margin-bottom: 8px;
}

.social-media ul {
  display: flex;
  flex-direction: column;
  gap: 8px;

  list-style: none;
  padding: 0;
  margin: 0;
}

.social-media a {
  display: flex;
  align-items: center;
  gap: 8px;

  padding: 6px 8px;
  border-radius: 6px;

  text-decoration: none;
  color: #333;
  font-size: 0.85rem;

  transition: background-color 0.2s ease;
}

.social-media a:hover {
  background-color: #f0f0f0;
}

.social-media .icon {
  width: 16px;
  height: 16px;
}

/* 방문자 카운터 */
.visitor-counter {
  margin-top: 15px;

  font-size: 0.9rem;
  font-weight: bold;
}

/* 방명록 */
.guestbook {
  margin-top: 20px;
}

.guestbook h5 {
  margin-bottom: 8px;
}

.guestbook-list {
  display: flex;
  flex-direction: column;
  gap: 8px;

  height: 150px;
  overflow-y: auto;
}

.guestbook-item {
  padding: 8px;

  background: #f9f9f9;
  border: 1px solid #eee;
  border-radius: 6px;

  font-size: 0.8rem;
}

.item-header {
  margin-bottom: 4px;
  font-weight: bold;
}

.item-msg {
  margin: 0;
  color: #333;

  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.no-guestbook {
  padding: 10px 0;

  color: #888;
  font-size: 0.75rem;
  text-align: center;
}

/* 방명록 입력 */
.guestbook-form {
  display: flex;
  flex-direction: column;
  gap: 6px;

  margin-bottom: 12px;
}

.guestbook-form input,
.guestbook-form textarea {
  width: 100%;
  padding: 6px;
  box-sizing: border-box;

  border: 1px solid #ccc;
  border-radius: 4px;

  font-size: 0.8rem;
  font-family: inherit;
  resize: none;
}

.guestbook-form button {
  padding: 6px;

  background-color: #333;
  color: white;

  border: none;
  border-radius: 4px;

  cursor: pointer;
  font-size: 0.8rem;
}

.guestbook-form button:hover {
  background-color: #555;
}

.guestbook-form button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* 태블릿 및 모바일 */
@media (max-width: 760px) {
  .main {
    flex-direction: column;
  }

  .main aside {
    width: 100%;

    padding-right: 0;
    padding-bottom: 16px;

    border-right: none;
    border-bottom: 1px solid #eee;
  }

  .main .content {
    padding-left: 0;
    padding-top: 16px;
  }

  .social-media ul {
    flex-direction: row;
    flex-wrap: wrap;
  }
}
</style>