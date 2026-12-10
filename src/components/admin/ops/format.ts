export const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "—");
export const dateTime = (iso: string | null | undefined) => (iso ? iso.slice(0, 16).replace("T", " ") : "—");
