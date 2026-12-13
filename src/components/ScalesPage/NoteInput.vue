<template>
  <div class="input-group note-input">
    <input v-model.number="draft" type="number" class="form-control" min="0" :max="MAX_NOTE" step="1"
           :class="{'is-invalid': !valid}" :aria-label="label" @change="commit" @focus="$event.target.select()">
    <span class="input-group-text note-name">{{ valid ? noteName(draft) : "–" }}</span>
  </div>
</template>

<script>
import { MAX_NOTE, noteName } from "@/assets/js/NoteMap"

// MIDI note by its number, with its name next to it. The value is emitted when the number is entered, not on every digit
export default {
  name: "NoteInput",
  props: {
    modelValue: {type: Number, required: true},
    label: {type: String, required: true},
  },
  emits: ["update:modelValue"],
  data() {
    return {MAX_NOTE, draft: this.modelValue}
  },
  computed: {
    valid() {
      return Number.isInteger(this.draft) && this.draft >= 0 && this.draft <= MAX_NOTE
    },
  },
  watch: {
    modelValue(value) {
      this.draft = value
    },
  },
  methods: {
    noteName,
    commit() {
      if (!this.valid) this.draft = this.modelValue
      else if (this.draft !== this.modelValue) this.$emit("update:modelValue", this.draft)
    },
  },
}
</script>

<style scoped>
.note-input {
  width: 9rem;
}

.note-name {
  width: 3.75rem;
  justify-content: center;
}
</style>
