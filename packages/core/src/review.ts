import type { Account, Transaction } from "./model";

/** First matching rule wins. Tested against the description. */
export const CATEGORY_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bfee\b|fees|komisij|commission|maksa par|annual charge|gada maksa|late payment|soda nauda|interest charge|overdraft|apkalpo/i, "Fees & charges"],
  [/rimi|maxima|lidl|top!|elvi|mego|aibe|grocer/i, "Groceries"],
  [/caf|restor|restaurant|lido|pica|pizza|burger|wolt|bolt food|mcdonald|kfc|coffee|kafij/i, "Eating out"],
  [/circle k|neste|viada|virsi|bolt|taxi|rigas satiksme|satiksme|fuel|degviel|uber|parking|stavviet/i, "Transport"],
  [/latvenergo|elektrum|tet|lmt|tele2|bite|gaso|rigas udens|utilit|ūdens|siltum/i, "Utilities"],
  [/aptieka|apotheka|benu|pharm|clinic|zobar|doctor|veselib/i, "Health"],
  [/rent|ire|apsaimn|housing|mortgage|kredits/i, "Housing"],
  [/netflix|spotify|forum cinemas|kino|steam|ticket|bilet/i, "Entertainment"],
  [/depo|ikea|h&m|zara|amazon|aliexpress|euronics|220\.lv|shop/i, "Shopping"],
];

/** Descriptions that make money coming in look expected (no review needed). */
export const INCOME_HINT =
  /salary|alga|wage|refund|atmaks|return|interest|procent|dividend|bonus|transfer|p[aā]rskait|top-?up|deposit|iemaks|incoming|ien[aā]kum|payment received|repayment/i;

export const NO_DESCRIPTION = "(no description)";

/** Money in is "Income"; money out gets the first matching rule, else "Other". */
export function autoCategory(description: string, amount: number, categories: readonly string[]): string {
  if (amount > 0) return "Income";
  for (const [re, c] of CATEGORY_RULES) if (re.test(description) && categories.includes(c)) return c;
  return "Other";
}

type TxLike = Pick<Transaction, "accountId" | "date" | "amount" | "description" | "category">;

/**
 * Reasons a transaction should be looked at, or [] if it looks fine.
 * `others` are existing transactions used for the duplicate check.
 */
export function reviewReasons(t: TxLike, account: Account | undefined, others: readonly TxLike[]): string[] {
  const r: string[] = [];
  if (!t.description || t.description === NO_DESCRIPTION) r.push("No description");
  if (t.amount < 0 && t.category === "Other") r.push("No category matched");
  if (t.amount > 0 && account?.type === "credit") r.push("Money into a credit card: a refund or a card repayment?");
  else if (t.amount > 0 && !INCOME_HINT.test(t.description || "")) r.push("Money in: income, a refund or a transfer?");
  const dup = others.find(
    (o) => o !== t && o.accountId === t.accountId && o.date === t.date && o.amount === t.amount && o.description !== t.description,
  );
  if (dup) r.push(`Possible duplicate of “${dup.description}”`);
  return r;
}

/** Transactions waiting in the review queue, oldest first. */
export function reviewQueue(transactions: readonly Transaction[]): Transaction[] {
  return transactions.filter((t) => !t.deleted && t.review).sort((a, b) => a.date.localeCompare(b.date));
}
