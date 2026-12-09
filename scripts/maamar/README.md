# Étude de la semaine (Haim Rotenberg) — mise en forme automatique

Chaque mercredi, le texte arrive sous la forme « Un petit mot sur la paracha de la semaine – <Paracha> ».

```bash
python3 scripts/maamar/mettre-en-forme.py "Un petit mot sur la paracha.docx" --titre "Mikets – L’universalisme hébraïque : grandeur et limites du rêve de Yossef" --sortie sortie/
```

Produit `<Paracha>_Haim.docx` et `<Paracha>_Haim.pdf` :
- en-tête du modèle (`modele-entete.docx`) : בס"ד, logo LILMOD, « PARACHAT <PARACHA> », titre en gras italique ;
- la ligne « Un petit mot sur la paracha… » est retirée ;
- texte français dans la police du document, aligné à gauche ; hébreu, gras et notes de bas de page conservés ;
- bloc de fin du modèle : « Pour recevoir l’article Paracha… LILMOD-FLASH » (lien WhatsApp), logo Lilmod-Fr, « PAR HAIM ROTENBERG ».

Ensuite : PDF déposé sur Google Drive (partage « toute personne disposant du lien »), puis lien raccourci avec Bitly
(`POST https://api-ssl.bitly.com/v4/shorten`, jeton d'API Bitly).
