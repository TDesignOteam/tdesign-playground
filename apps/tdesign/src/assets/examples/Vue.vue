<template>
  <t-popup
    :content="content"
    show-arrow
    trigger="click"
  >
    <t-button variant="outline">
      打开 Demo
    </t-button>
  </t-popup>
</template>

<script>
import {
  Button, Popup, version,
} from 'tdesign-vue';

export default {
  components: {
    TButton: Button,
    TPopup: Popup,
  },
  data() {
    return {
      content: `Hello, TDesign ${version}!`,
    };
  },
};
</script>
