"""Makes the sample statements in test/statements: the same made-up six months in every format we read.

    python3 scripts/make-statement-fixtures.py     (needs openpyxl and LibreOffice)

Nobody's real data. The tests say which bills are in it (lib/statements/*.test.ts).
"""
import csv, datetime as dt, json, pathlib, subprocess, tempfile
from openpyxl import Workbook

OUT = pathlib.Path(__file__).resolve().parent.parent / "test" / "statements"
D = lambda s: dt.date.fromisoformat(s)
CARD = "COMPRA TARJ. 4940XXXXXXXX1234 "
rows: list[tuple[dt.date, str, int]] = []
def add(text, *when_amount):
    for day, cents in when_amount: rows.append((D(day), text, cents))
def monthly(text, day, cents, months=range(7, 13)):
    for i, m in enumerate(months): rows.append((dt.date(2026, m, day), text, cents[i] if isinstance(cents, list) else cents))

# Money in
for m, day in ((6, 26), (7, 28), (8, 28), (9, 28), (10, 28), (11, 27)): rows.append((dt.date(2026, m, day), "NOMINA EMPRESA EJEMPLO SL", 265000))
# Bills
for m, name in zip(range(7, 13), ("JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE")):
    rows.append((dt.date(2026, m, 1), f"TRANSFERENCIA A FAVOR DE JOSE GARCIA LOPEZ CONCEPTO: ALQUILER {name}", -95000))
monthly(CARD + "NETFLIX.COM AMSTERDAM", 5, -1799)
monthly(CARD + "SPOTIFY P2A4B6C8 STOCKHOLM", 12, [-1099] * 3 + [-1199] * 3)                      # price rise
monthly(CARD + "BASIC-FIT SPAIN MADRID", 3, -2999, range(7, 10))                                   # cancelled in September
add("RECIBO IBERDROLA CLIENTES S.A.U. Nº RECIBO 0049 1234 567 ABCDEFG", ("2026-07-08", -8410), ("2026-09-09", -9730), ("2026-11-10", -7660))  # every two months
monthly("RECIBO VODAFONE ESPAÑA, S.A.U. REF. MANDATO 00012345", 7, [-4500, -4500, -4850, -4500, -4500, -4500])
add("RECIBO MAPFRE ESPAÑA SEGURO AUTO POLIZA 0987654321", ("2026-10-14", -41250))                  # once: yearly?
monthly("CUOTA PRESTAMO 0182-1234-56-7890", 6, -18000)
monthly(CARD + "ESTUDIO PILATES LA LATINA", 10, -3500)                                             # a company we don't know
monthly(CARD + "AMAZON PRIME*2K4LU6 LUXEMBOURG", 21, -499, range(7, 12))
add("COMISION MANTENIMIENTO CUENTA", ("2026-06-30", -1200), ("2026-09-30", -1200))                 # every three months
# Not bills
monthly("BIZUM A MARIA PEREZ RUIZ", 10, -2000)
monthly("TRASPASO A CUENTA AHORRO", 2, -30000)
monthly("LIQUIDACION TARJETA DE CREDITO", 4, [-22010, -18945, -30120, -9950, -14305, -20160])
monthly("REINTEGRO CAJERO 4B GRAN VIA", 15, -5000, range(7, 13))
add(CARD + "MERCADONA GRAN VIA MADRID", *[(d, c) for d, c in (("2026-06-22", -6412), ("2026-07-04", -7120), ("2026-07-18", -5533), ("2026-08-08", -8067), ("2026-08-29", -4391), ("2026-09-12", -6974), ("2026-09-26", -5208), ("2026-10-10", -7745), ("2026-10-24", -6083), ("2026-11-07", -5912), ("2026-11-21", -7336), ("2026-12-05", -8154), ("2026-12-19", -6690))])
add(CARD + "CAFETERIA SOL MADRID", *[(f"2026-{m:02d}-{d:02d}", -320) for m in range(7, 13) for d in (4, 13)])   # twice a month, always the same
add(CARD + "AMZN MKTP ES*9X2 LUXEMBOURG", ("2026-07-09", -2399), ("2026-08-19", -5490), ("2026-10-02", -1275), ("2026-11-27", -8999))
add(CARD + "ZARA GRAN VIA MADRID", ("2026-09-17", -3995))
add("DEVOLUCION COMPRA ZARA GRAN VIA MADRID", ("2026-09-22", 3995))
rows.sort(key=lambda r: (r[0], r[1]))

euros = lambda c: f"{abs(c) // 100:,}".replace(",", ".") + f",{abs(c) % 100:02d}"
signed = lambda c: ("-" if c < 0 else "") + euros(c)
balance = 412055; table = []
for day, text, cents in rows:
    balance += cents; table.append((day, text, cents, balance))
TOP = [["Movimientos de la cuenta"], ["Titular", "PERSONA DE EJEMPLO"], [], []]
OUT.mkdir(parents=True, exist_ok=True)
(OUT / "six-months.json").write_text(json.dumps([{"date": d.isoformat(), "description": " ".join(t.split()), "amountCents": c} for d, t, c in rows], ensure_ascii=False, indent=1) + "\n")

# CSV the Spanish way: semicolons, decimal commas, old Windows accents, some lines on top.
with open(OUT / "spanish.csv", "w", newline="", encoding="cp1252") as f:
    w = csv.writer(f, delimiter=";"); w.writerows(TOP); w.writerow(["Fecha operación", "Fecha valor", "Concepto", "Importe", "Divisa", "Saldo", "Divisa"])
    for d, t, c, b in table: w.writerow([d.strftime("%d/%m/%Y"), d.strftime("%d/%m/%Y"), t, signed(c), "EUR", signed(b), "EUR"])
# CSV the international way: commas, points, UTF-8, English headings, quoted text.
with open(OUT / "english.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f, quoting=csv.QUOTE_ALL); w.writerow(["Type", "Product", "Started Date", "Completed Date", "Description", "Amount", "Fee", "Currency", "State", "Balance"])
    def kind(t, c):
        if t.startswith("COMPRA"): return "CARD_PAYMENT"
        if t.startswith("DEVOLUCION"): return "CARD_REFUND"
        if t.startswith(("TRANSFERENCIA", "BIZUM", "TRASPASO")): return "TRANSFER"
        return "TOPUP" if c > 0 else "DIRECT_DEBIT"
    for d, t, c, b in table: w.writerow([kind(t, c), "Current", f"{d} 10:11:12", f"{d} 12:00:00", t, f"{c / 100:.2f}", "0.00", "EUR", "COMPLETED", f"{b / 100:.2f}"])
    w.writerow(["CARD_PAYMENT", "Current", "2026-12-19 10:11:12", "", "PENDIENTE", "-9.99", "0.00", "EUR", "PENDING", ""])
    w.writerow(["CARD_PAYMENT", "Current", "2026-12-18 10:11:12", "2026-12-18 12:00:00", "LONDON SHOP", "-9.99", "0.00", "GBP", "COMPLETED", "10.00"])

# Excel from openpyxl: real dates and numbers, a second description column, charges and credits apart.
book = Workbook(); cover = book.active; cover.title = "Portada"; cover["A1"] = "Tu banco de ejemplo"
sheet = book.create_sheet("Movimientos")
for r in TOP: sheet.append(r)
sheet.append(["", "F. CONTABLE", "F. VALOR", "CONCEPTO", "OBSERVACIONES", "CARGOS", "ABONOS", "SALDO (€)"])
for d, t, c, b in table:
    first, _, rest = t.partition(" ")
    sheet.append([None, d, d, first, rest, -c / 100 if c < 0 else None, c / 100 if c > 0 else None, b / 100])
for row in sheet.iter_rows(min_row=6, min_col=2, max_col=3):
    for cell in row: cell.number_format = "dd/mm/yyyy"
book.save(OUT / "openpyxl.xlsx")

# The same table as LibreOffice saves it, from a sheet with text amounts and dates.
with tempfile.TemporaryDirectory() as tmp:
    src = pathlib.Path(tmp) / "libreoffice.csv"
    with open(src, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["F. VALOR", "CATEGORÍA", "DESCRIPCIÓN", "COMENTARIO", "IMPORTE (€)", "SALDO (€)"])
        for d, t, c, b in table: w.writerow([d.strftime("%d/%m/%Y"), "Otros gastos", t, "", f"{c / 100:.2f}", f"{b / 100:.2f}"])
    # Column 1 is a date, day first.
    subprocess.run(["soffice", "--headless", "--convert-to", "xlsx", "--infilter=CSV:44,34,76,1,1/4", "--outdir", str(OUT), str(src)], check=True, capture_output=True)

# A web page saved with an .xls name, as some banks do.
esc = lambda s: str(s).replace("&", "&amp;").replace("<", "&lt;").replace("Ñ", "&Ntilde;")
cells = lambda tag, values: "<tr>" + "".join(f"<{tag} class='c'><b>{esc(v)}</b>&nbsp;</{tag}>" for v in values) + "</tr>"
(OUT / "web-table.xls").write_text("<html><head><style>td{color:#000}</style></head><body><table><tr><td colspan=4>Movimientos</td></tr></table>\n<table>" + cells("td", ["Fecha", "Concepto", "Importe EUR", "Saldo"]) + "\n".join(cells("td", [d.strftime("%d-%m-%Y"), t, signed(c) + " EUR", signed(b)]) for d, t, c, b in table) + "</table></body></html>", encoding="latin-1")

# Norma 43: 80 characters a record.
n43 = lambda s: s.ljust(80)[:80]
sign = lambda c: ("1" if c < 0 else "2") + f"{abs(c):014d}"
day6 = lambda d: d.strftime("%y%m%d")
def common(t):
    for word, code in (("NOMINA", "15"), ("RECIBO", "03"), ("CUOTA PRESTAMO", "05"), ("TRANSFERENCIA", "04"), ("TRASPASO", "04"), ("BIZUM", "04"), ("REINTEGRO", "11"), ("COMISION", "17"), ("COMPRA", "12"), ("LIQUIDACION", "12")):
        if t.startswith(word): return code
    return "99"
lines = [n43("11" + "0182" + "1234" + "0001234567" + "260620" + "261220" + sign(412055) + "978" + "3" + "PERSONA DE EJEMPLO")]
for d, t, c, b in table:
    lines.append(n43("22" + "    " + "1234" + day6(d) + day6(d) + common(t) + "000" + sign(c) + "0" * 10 + "0" * 12))
    words = t[:76]; lines.append(n43("23" + "01" + words[:38].ljust(38) + words[38:76]))
out = [c for *_, c, _ in table if c < 0]; inn = [c for *_, c, _ in table if c > 0]
lines.append(n43("33" + "0182" + "1234" + "0001234567" + f"{len(out):05d}{-sum(out):014d}{len(inn):05d}{sum(inn):014d}" + sign(balance) + "978"))
lines.append(n43("88" + "9" * 18 + f"{len(lines):06d}"))
(OUT / "norma43.txt").write_text("\r\n".join(lines) + "\r\n", encoding="latin-1")
print(len(rows), "transactions,", sum(c for _, _, c in rows) / 100, "€ net")
