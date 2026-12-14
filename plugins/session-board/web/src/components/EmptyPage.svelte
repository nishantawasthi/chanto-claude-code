<script lang="ts">
  let { title, explanation, command }: { title: string; explanation: string; command: string } = $props()
</script>

<div class="empty-page">
  <h2>{title}</h2>
  <p>{explanation}</p>
  <p class="prompt-line">{command}</p>
</div>
