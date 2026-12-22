<template>
  <Popup
    :content="`Hello, TDesign ${version}!`"
    show-arrow
    trigger="click"
  >
    <Button variant="outline">
      打开 Demo
    </Button>
  </Popup>
</template>

<script setup>
import {
  Button, Popup, version,
} from 'tdesign-vue-next';
</script>
