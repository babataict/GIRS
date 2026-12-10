export const formatNaira = (n: number) =>
  "₦" + n.toLocaleString("en-NG", { maximumFractionDigits: 0 });

/** Money is stored as integer kobo (Rule 7); convert only for display. */
export const formatKobo = (kobo: number) => {
  const whole = kobo % 100 === 0;
  return (
    "₦" +
    (kobo / 100).toLocaleString("en-NG", {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
};
