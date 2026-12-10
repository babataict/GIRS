export const pageMeta = (title: string, description: string) => () => ({
  meta: [
    { title: `${title} — GIRS e-Tax` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} — GIRS e-Tax` },
    { property: "og:description", content: description },
  ],
});
