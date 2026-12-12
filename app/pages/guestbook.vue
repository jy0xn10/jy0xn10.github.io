<script setup lang="ts">
import DrawingGuestbook from '~/components/DrawingGuestbook.vue';
import { onMounted } from 'vue'


onMounted(() => {
    alert("그림판에 오신것을 환영합니다! 자유롭게 그림을 그려주세요. 단, 타인의 그림을 망치거나, 도배를 하는 등의 악성 행위는 삼가해주시기 바랍니다.")
})
</script>


<template>
  <div class="about-content">
    <div>
        <DrawingGuestbook/>
    </div>
  </div>
</template>

<style scoped>
.about-content {
  color: #333;
  line-height: 1.7;
}
</style>
