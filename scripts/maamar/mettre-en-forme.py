#!/usr/bin/env python3
"""
Mise en forme de l'étude de la semaine (« Un petit mot sur la paracha ») au format LILMOD.

Entrée : le .docx reçu le mercredi (première ligne « Un petit mot sur la paracha de la semaine – Miqets »).
Sortie : <Paracha>_Haim.docx et <Paracha>_Haim.pdf, avec l'en-tête du modèle :
         בס"ד, logo LILMOD, « PARACHAT <PARACHA> », titre en gras italique centré.
Le corps du texte (hébreu, citations, notes de bas de page, gras) est conservé tel quel.

Usage :
  python3 scripts/maamar/mettre-en-forme.py entree.docx --titre "Mikets – L’universalisme hébraïque : …" [--paracha Mikets] [--sortie dossier]
"""
import argparse
import copy
import io
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import docx
from docx.oxml.ns import qn

ICI = Path(__file__).resolve().parent
MODELE = ICI / 'modele-entete.docx'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'


def paracha_depuis_titre(texte):
    """« Un petit mot sur la paracha de la semaine – Miqets » → « Mikets »."""
    m = re.search(r'paracha[^–—-]*[–—-]\s*(.+)$', texte.strip(), re.I)
    if not m:
        return ''
    nom = m.group(1).strip().strip('\xa0').strip()
    return nom.replace('q', 'k').replace('Q', 'K')  # Miqets → Mikets (orthographe LILMOD)


def premier_run_texte(p):
    for r in p._p.iter(qn('w:r')):
        if r.find(qn('w:t')) is not None:
            return r
    return None


def remplacer_texte(p, texte):
    """Garde les sauts de ligne de tête du paragraphe, remplace tout le texte par un seul run (même format)."""
    modele = premier_run_texte(p)
    rpr = copy.deepcopy(modele.find(qn('w:rPr'))) if modele is not None else None
    for r in list(p._p.iter(qn('w:r'))):
        if r.find(qn('w:t')) is not None:
            r.getparent().remove(r)
    for e in list(p._p.iter(qn('w:proofErr'))):
        e.getparent().remove(e)
    run = p._p.makeelement(qn('w:r'), {})
    if rpr is not None:
        run.append(rpr)
    t = run.makeelement(qn('w:t'), {qn('xml:space'): 'preserve'})
    t.text = texte
    run.append(t)
    p._p.append(run)


def construire(entree, titre, paracha, sortie):
    doc = docx.Document(entree)
    modele = docx.Document(MODELE)

    # 1. Retirer la ligne « Un petit mot sur la paracha… » et les lignes vides qui la suivent
    paras = doc.paragraphs
    detecte = ''
    i = 0
    while i < len(paras) and not paras[i].text.strip():
        i += 1
    if i < len(paras) and re.search(r'petit mot|paracha de la semaine', paras[i].text, re.I):
        detecte = paracha_depuis_titre(paras[i].text)
        paras[i]._p.getparent().remove(paras[i]._p)
        paras = doc.paragraphs
        while paras and not paras[0].text.strip() and not paras[0]._p.xpath('.//w:drawing'):
            paras[0]._p.getparent().remove(paras[0]._p)
            paras = doc.paragraphs
    paracha = paracha or detecte
    if not paracha:
        sys.exit('Paracha introuvable : précisez --paracha')

    # 1 bis. Corps du texte au format du modèle :
    #  - le français passe dans la police normale du document (Aptos) au lieu de la police « hébreu » (Arial) ;
    #  - alignement à gauche au lieu de justifié (les paragraphes en hébreu gardent leur sens de lecture).
    for r in doc.element.body.iter(qn('w:rFonts')):
        for att in ('w:asciiTheme', 'w:hAnsiTheme'):
            if r.get(qn(att)) == 'minorBidi':
                r.set(qn(att), 'minorHAnsi')
    for p in doc.paragraphs:
        ppr = p._p.find(qn('w:pPr'))
        if ppr is None or ppr.find(qn('w:bidi')) is not None:
            continue
        jc = ppr.find(qn('w:jc'))
        if jc is not None and jc.get(qn('w:val')) in ('both', 'distribute'):
            ppr.remove(jc)

    # 2. Copier l'en-tête du modèle (בס"ד, logo, PARACHAT, titre, ligne vide)
    entete = [copy.deepcopy(p._p) for p in modele.paragraphs[:5]]
    for el in entete:
        for blip in el.iter(f'{{{A}}}blip'):
            ancien = blip.get(f'{{{R}}}embed')
            image = modele.part.related_parts[ancien]
            nouveau, _ = doc.part.get_or_add_image(io.BytesIO(image.blob))
            blip.set(f'{{{R}}}embed', nouveau)
    corps = doc.element.body
    for k, el in enumerate(entete):
        corps.insert(k, el)
    p_paracha, p_titre = doc.paragraphs[2], doc.paragraphs[3]
    remplacer_texte(p_paracha, f'PARACHAT {paracha.upper()}')
    # Le paragraphe du titre commence par une espace insécable puis un saut de ligne : on les garde.
    runs_texte = [r for r in p_titre._p.iter(qn('w:r')) if r.find(qn('w:t')) is not None]
    for r in runs_texte[1:]:
        r.getparent().remove(r)
    for e in list(p_titre._p.iter(qn('w:proofErr'))):
        e.getparent().remove(e)
    run = copy.deepcopy(runs_texte[-1]) if len(runs_texte) > 1 else copy.deepcopy(runs_texte[0])
    for t in run.iter(qn('w:t')):
        t.text = titre
        t.set(qn('xml:space'), 'preserve')
    rpr = run.find(qn('w:rPr'))
    if rpr is not None and rpr.find(qn('w:i')) is None:
        rpr.append(rpr.makeelement(qn('w:i'), {}))
    p_titre._p.append(run)

    sortie.mkdir(parents=True, exist_ok=True)
    nom = re.sub(r'[^\w-]+', '_', paracha.strip()).strip('_') + '_Haim'
    chemin_docx = sortie / f'{nom}.docx'
    doc.save(chemin_docx)

    # 3. PDF via LibreOffice. La police Aptos (Word) n'existe pas ici : Carlito, très proche, la remplace pour le PDF.
    with tempfile.TemporaryDirectory() as tmp:
        tmpdocx = Path(tmp) / f'{nom}.docx'
        with zipfile.ZipFile(chemin_docx) as zin, zipfile.ZipFile(tmpdocx, 'w', zipfile.ZIP_DEFLATED) as zout:
            for item in zin.infolist():
                data = zin.read(item.filename)
                if item.filename.endswith('.xml'):
                    data = data.replace(b'Aptos Display', b'Carlito').replace(b'Aptos', b'Carlito')
                zout.writestr(item, data)
        subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', tmp, str(tmpdocx)], check=True, capture_output=True, timeout=180)
        shutil.copy(Path(tmp) / f'{nom}.pdf', sortie / f'{nom}.pdf')
    return chemin_docx, sortie / f'{nom}.pdf', paracha


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('entree', type=Path)
    ap.add_argument('--titre', required=True, help='Titre de l’étude, ex. « Mikets – L’universalisme hébraïque : … »')
    ap.add_argument('--paracha', default='', help='Nom de la paracha (sinon lu dans la première ligne)')
    ap.add_argument('--sortie', type=Path, default=Path('.'))
    a = ap.parse_args()
    d, p, paracha = construire(a.entree, a.titre, a.paracha, a.sortie)
    print(f'Paracha : {paracha}\nWord : {d}\nPDF : {p}')


if __name__ == '__main__':
    main()
