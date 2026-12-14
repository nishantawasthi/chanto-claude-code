<script lang="ts">
  let { symbol, className = '', style }: { symbol: string; className?: string; style?: string } = $props()
</script>

<svg class="icon {className}" aria-hidden="true" {style}><use href="#{symbol}" /></svg>
