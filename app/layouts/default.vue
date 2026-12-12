<template>
  <div class="wrapper">
    <div class="main-container">
      <div class="banner">
        <img src="/images/image01.png" alt="Ryuon Space" />
      </div>
      <nav>
        <ul>
            <li>
                <NuxtLink to="/">
                    Home
                </NuxtLink>
            </li>
            <li>
                <NuxtLink to="/guestbook">
                    Guestbook
                </NuxtLink>
            </li>
        </ul>
      </nav>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.wrapper {
  display: flex;
  justify-content: center;
  align-items: flex-start;

  width: 100%;
  min-height: 100vh;
  padding: 25px 0;
  box-sizing: border-box;

  background-image: url('/images/background.png');
  background-repeat: repeat;
}

.main-container {
  display: flex;
  flex-direction: column;

  width: 60%;
  max-width: 1000px;
  min-height: calc(100vh - 50px);

  background-color: white;
  border-radius: 15px;
  overflow: hidden;
}

.banner {
  width: 100%;
  line-height: 0;
}

.banner img {
  display: block;
  width: 100%;
  height: auto;
}

nav {
    width: 100%;
    padding: 10px 15px;
    box-sizing: border-box;
}

nav ul {
    display: flex;
    align-items: center;
    gap: 10px;

    list-style: none;
    padding: 0;
    margin: 0;
}

nav li a {
    display: inline-block;

    padding: 7px 18px;

    background-color: #f8c8dc;
    color: #fff;

    text-decoration: none;
    border-radius: 8px;

    font-size: 0.9rem;
    font-weight: bold;

    transition: background-color 0.2s ease;
}

nav li a:hover {
    background-color: #f29cbe;
}

/* 모바일 */
@media (max-width: 760px) {
  .main-container {
    width: 92%;
  }
}

@media (max-width: 480px) {
  .wrapper {
    padding: 0;
  }

  .main-container {
    width: 100%;
    min-height: 100vh;
    border-radius: 0;
  }
}
</style>