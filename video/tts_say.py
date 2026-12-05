# How the voice should say English terms and abbreviations. Subtitles keep the original spelling.
SAY = [
    ("Kalibra AI", "Kalibra Eyay"), ("Scale AI'ın", "Skeyl Eyay'ın"), ("AI ", "Eyay "),
    ("Outlier'ın", "Autlayır'ın"), ("Outlier ", "Autlayır "), ("Mercor'un", "Mörkor'un"), ("Claude'u", "Klod'u"), ("GitHub", "Githab"), ("Airtm'de", "Eyirtiem'de"), ("Airtm", "Eyirtiem"), ("PayPal", "Peypal"), ("ORCID", "Orkid"), ("MCP", "Em Si Pi"),
    ("Avalanche'a", "Avalanş'a"), ("Avalanche", "Avalanş"), ("C-Chain'de", "Si Çeyn'de"), ("L1'inde", "El Van'ında"),
    ("Fuji", "Fuci"), ("Circle USDC", "Sörkıl'ın doları"), ("USDC", "dolar"), ("Circle", "Sörkıl"),
    ("escrow'a", "eskrova"), ("stake'i", "steyki"), ("stake eder", "steyk eder"), ("Merkle", "Mörkıl"),
    ("KALI", "Kali"), ("gas'ı", "gazı"),
]

def spoken(t: str) -> str:
    for a, b in SAY:
        t = t.replace(a, b)
    return t
