// Raw values never leave the caller-owned in-memory vault. No storage, fetch or logging here.
const EMAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9-])/g;
const UPI = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._-]{1,256}@(okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|ptyes|pthdfc|ptsbi|ptaxis|apl|rapl|yapl|upi|ikwik|freecharge|airtel|jio|barodampay|kotak|kotak811|icici|hdfcbank|sbi|axisbank|indus|indie|federal|fifederal|aubank|bandhan|boi|cnrb|dbs|dlb|hsbc|idbi|indianbank|allbank|kbl|pnb|uco|unionbank|jupiteraxis|sliceaxis|slicepay|slc|superyes|yescred|yesfam|yesg|yespop|yespay|abfspay|inhdfc|oneyes|fam|naviaxis|pingpay|waaxis|wahdfcbank|waicici|wasbi|postbank|sib|iob|mahb|fbl|mboi|pz|bpunity|tapicici|fkaxis)(?![A-Za-z0-9_-]|\.[A-Za-z0-9])/gi;
const PHONE = /(?<![0-9A-Za-z+₹])(?:\+?91[\s.\-]?|0091[\s.\-]?|0[\s.\-]?)?([6-9]\d{4}[\s.\-]?\d{5}|[6-9]\d{2}[\s.\-]?\d{3}[\s.\-]?\d{4}|[6-9]\d{9})(?![0-9A-Za-z])/g;
type Kind = 'EMAIL' | 'UPI' | 'PHONE';
export class PiiVault {
  private tokens = new Map<string, string>();
  private originals = new Map<string, string>();
  private counts: Record<Kind, number> = { EMAIL: 0, PHONE: 0, UPI: 0 };
  private reserved = new Set<string>();
  mask(input: string) {
    for (const token of input.match(/\[(?:EMAIL|UPI|PHONE)_\d+\]/g) || []) this.reserved.add(token);
    let found = 0;
    const token = (kind: Kind, canonical: string, original: string) => {
      found++;
      const key = kind + ':' + canonical;
      const existing = this.tokens.get(key);
      if (existing) return existing;
      let id: string;
      do { id = '[' + kind + '_' + (++this.counts[kind]) + ']'; } while (this.reserved.has(id));
      this.tokens.set(key, id); this.originals.set(id, original); return id;
    };
    const text = input.replace(EMAIL, m => token('EMAIL', m.toLowerCase(), m))
      .replace(UPI, m => token('UPI', m.toLowerCase(), m))
      .replace(PHONE, (m, core: string, index: number, whole: string) => {
        const digits = core.replace(/\D/g, '');
        if (digits.length !== 10 || /(?:₹|\b(?:INR|Rs\.?))\s*$/i.test(whole.slice(Math.max(0,index-10),index))) return m;
        return token('PHONE', digits, m);
      });
    return { text, found, unique: this.originals.size };
  }
  restoreLocal(input: string) { return input.replace(/\[(EMAIL|UPI|PHONE)_\d+\]/g, t => this.originals.get(t) ?? t); }
  clear() { this.tokens.clear(); this.originals.clear(); this.reserved.clear(); this.counts = { EMAIL: 0, PHONE: 0, UPI: 0 }; }
}
export function previewMask(input: string) { return new PiiVault().mask(input); }
