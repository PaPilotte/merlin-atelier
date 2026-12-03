# STT français (incl. Québec) local, gratuit, CPU seul — état décembre 2026

Note de méthode : la session de recherche n'avait pas accès direct à huggingface.co, arxiv.org, kyutai.org, alphacephei.com ni hermes-agent.nousresearch.com (DNS bloqué). Beaucoup de chiffres viennent donc d'extraits de moteur de recherche qui citent ces pages, ou de GitHub. Les citations pointent vers la source d'origine, mais on n'a pas pu relire chaque tableau en entier. Aucun benchmark n'a été lancé localement. La plupart des chiffres de vitesse CPU viennent de CPU de bureau (i7-12700K, Ryzen 9800X3D). Un portable sera plus lent, probablement d'un facteur 1,5 à 3 (estimation, sans source).

## 1. faster-whisper (CTranslate2, int8) : vitesse, RAM, WER français, problèmes ; intégration Hermes Agent

### Takeaway
Seul benchmark CPU officiel : le modèle `small` en int8 sur 8 threads d'un i7-12700K tourne à environ RTF 0,13 avec ~1,5 Go de RAM. C'est faisable pour la dictée, mais la précision française de `small` est médiocre. Les modèles turbo et large sont plus précis mais nettement plus lents sur CPU. Hermes Agent utilise faster-whisper comme STT local optionnel, installé via l'extra « voice ».

### Cited Findings
- Benchmark CPU du README, modèle `small`, beam 5, i7-12700K, 8 threads :

  | Implémentation | Type de calcul | Temps | RAM |
  |---|---|---|---|
  | openai/whisper | fp32 | 6m58s | 2335 Mo |
  | whisper.cpp | fp32 | 2m05s | 1049 Mo |
  | whisper.cpp (OpenVINO) | fp32 | 1m45s | 1642 Mo |
  | faster-whisper | fp32 | 2m37s | 2257 Mo |
  | faster-whisper | int8 | 1m42s | 1477 Mo |
  | faster-whisper, batch 8 | int8 | 51s | 3608 Mo |

  — [SYSTRAN/faster-whisper README](https://github.com/SYSTRAN/faster-whisper)
- Le README dit : « The default [VAD] behavior is conservative and only removes silence longer than 2 seconds ». Le VAD s'active avec `vad_filter=True`, se règle via `vad_parameters`, et est activé par défaut en transcription batch. — [faster-whisper README](https://github.com/SYSTRAN/faster-whisper)
- `distil-large-v3` est compatible avec faster-whisper, mais n'est benchmarké que sur GPU. Le README montre aussi `WhisperModel("turbo")` avec `BatchedInferencePipeline`, sans benchmark CPU. — [faster-whisper README](https://github.com/SYSTRAN/faster-whisper)
- Le distil-large-v3 officiel est anglais seulement. Pour le français, il existe des distillations communautaires. Le parent `bofenghuang/whisper-large-v3-french` est annoncé à 7,28 % de WER sur Common Voice 13 et 3,98 % sur MLS. `whisper-large-v3-french-distil-dec4` est annoncé à 8,37 % sur MLS. Ces chiffres sont auto-déclarés et le jeu de test est en partie le même domaine que l'entraînement. — [bofenghuang/whisper-large-v3-french](https://huggingface.co/bofenghuang/whisper-large-v3-french/blob/main/README.md?code=true), [distil-dec4](https://huggingface.co/bofenghuang/whisper-large-v3-french-distil-dec4/blob/main/README.md?code=true)
- WER français de Whisper-large-v3 sur MLS : environ 7,15 %, d'après le tableau du papier NVIDIA. — [arXiv 2509.14128](https://arxiv.org/pdf/2509.14128)
- Whisper base et small, WER français publiés (moyenne de plusieurs benchmarks) : 29,3 pour base et 17,4 pour small. — [JCAA, Zhang et al.](https://jcaa.caa-aca.ca/index.php/jcaa/article/view/4117)
- Hermes Agent :
  - La documentation officielle dit que si faster-whisper est installé, le mode voix fonctionne sans clé API pour le STT.
  - L'extra voice installe faster-whisper. Il est exclu sur Windows ARM64 natif et sur macOS Intel.
  - Modèles proposés : tiny, base, small, medium, large-v3. Clé de config : `stt.local.model` dans la doc officielle ; d'autres guides utilisent d'autres noms.
  - Calcul sur CPU par défaut, GPU s'il est disponible.
  - Repli possible sur une commande personnalisée via `HERMES_LOCAL_STT_COMMAND`.

  — [Hermes Agent Voice Mode docs](https://hermes-agent.nousresearch.com/docs/user-guide/features/voice-mode), [LumaDock tutorial](https://lumadock.com/tutorials/hermes-voice-mode-whisper-tts) (extraits de recherche ; la page n'a pas pu être ouverte)

### Inferences
- Si le README mesure bien 13 minutes d'audio, `small` int8 correspond à RTF ≈ 0,13 sur un i7 de bureau. Sur un portable, compter plutôt RTF 0,2 à 0,4. La durée de 13 min vient du README d'après ma mémoire ; elle n'a pas été revérifiée dans cette session.
- large-v3-turbo (809M paramètres, 4 couches de décodeur) en int8 sur un portable donnerait probablement RTF 0,3 à 1 et 1,5 à 2,5 Go de RAM. C'est utilisable pour la dictée de quelques secondes, mais ce n'est pas un bon choix pour le temps réel. Estimation, voir les Gaps.
- `medium` et `large-v3` sur CPU de portable seront probablement plus lents que le temps réel ou à la limite. À éviter pour le live.
- Hallucinations de Whisper sur le silence ou le bruit, par exemple des phrases du type « Sous-titres réalisés par… » : c'est un problème connu de la communauté. Le VAD (`vad_filter=True`) et `condition_on_previous_text=False` sont les remèdes habituels. Aucune source n'a été récupérée dans cette session pour ce point.

### Gaps
- Pas de RTF CPU publié et vérifié pour tiny, base, medium, large-v3-turbo et distil sur un CPU de portable. Il faut le mesurer sur la machine cible.
- WER français FLEURS ou Common Voice exacts de whisper-large-v3-turbo non récupérés (Hugging Face et arXiv inaccessibles).

## 2. whisper.cpp sur CPU

### Takeaway
En fp32, whisper.cpp est plus rapide et plus économe en RAM que faster-whisper fp32. faster-whisper int8 reste un peu plus rapide que whisper.cpp fp32. Je n'ai trouvé aucun face-à-face fiable en quantifié contre quantifié pour turbo.

### Cited Findings
- `small`, 8 threads : whisper.cpp fp32 2m05s pour 1049 Mo ; OpenVINO 1m45s ; faster-whisper int8 1m42s pour 1477 Mo. — [faster-whisper README](https://github.com/SYSTRAN/faster-whisper)
- Les comparatifs de vitesse whisper.cpp contre faster-whisper sont souvent trompeurs : beaucoup mesurent un seul passage sur un WAV de 30 s déjà chargé. — [DEV: why speed tests lie](https://dev.to/tildalice/whispercpp-vs-faster-whisper-why-speed-tests-lie-107o)
- Un comparatif 2026 non vérifié rapporte faster-whisper CPU seul à environ 3x le temps réel en large-v3 sur un M5 Pro. — [promptquorum](https://www.promptquorum.com/power-local-llm/local-whisper-stt-comparison-2026)

### Inferences
- whisper.cpp offre des modèles quantifiés GGML (q5_0, q8_0) et un exemple `stream`. Ce sont des faits connus du dépôt, mais ils n'ont pas été revérifiés ici. Son intérêt est surtout la faible RAM. Pour un serveur Python, faster-whisper est plus simple.

### Gaps
- Pas de chiffres CPU vérifiés de whisper.cpp avec turbo q5 ou q8 sur Intel ou AMD de portable.

## 3. NVIDIA Parakeet TDT 0.6B v3, Canary (onnx-asr, sherpa-onnx)

### Takeaway
Parakeet-TDT-0.6B-v3 couvre 25 langues européennes, dont le français. Il est plus précis que Whisper-large-v3 sur le français selon NVIDIA, et environ 20 à 36 fois plus rapide que le temps réel sur un CPU de bureau en ONNX. C'est le meilleur compromis précision/vitesse sur CPU pour la dictée. Il n'est pas nativement streaming, mais il est assez rapide pour faire du quasi-streaming segmenté par VAD.

### Cited Findings
- Couverture de v3 : 25 langues européennes, détection automatique de la langue, ponctuation. — [recherche, divers model cards](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3)
- WER français sur MLS (papier NVIDIA, auto-évalué) :

  | Modèle | WER |
  |---|---|
  | Canary-1B-v2 | ≈ 3,36 % |
  | Parakeet-TDT-0.6B-v3 | ≈ 4,97 % |
  | Voxtral-Mini-3B-2507 | ≈ 5,75 % |
  | Whisper-large-v3 | ≈ 7,15 % |

  — [arXiv 2509.14128](https://arxiv.org/pdf/2509.14128) (via extrait de recherche)
- FLEURS français : 5,26 % en F32 et 5,60 % en quantification Q4_K_M, d'après une évaluation tierce sur GPU. Moyenne officielle NVIDIA sur 25 langues FLEURS : 11,97 %. — [webAI Parakeet-Air](https://huggingface.co/webAI-Official/Parakeet-Air), [nvidia model card](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3)
- onnx-asr gère Parakeet v2/v3, Canary v1/v2, Whisper, GigaAM et les Zipformer Kaldi/Vosk 0.52+. Le VAD est recommandé pour les enregistrements longs, la limite étant d'environ 20 à 30 s par segment. — [istupakov/onnx-asr](https://github.com/istupakov/onnx-asr)
- RTFx (vitesse en multiple du temps réel) mesurés par onnx-asr :

  | Modèle | Ryzen 9800X3D | Cortex-A53 |
  |---|---|---|
  | Parakeet v2/v3 | 36 | 1,0 |
  | Canary v2 | 8 | — |

  — [istupakov/onnx-asr](https://github.com/istupakov/onnx-asr)
- Projet FastAPI/ONNX tiers en int8 :
  - environ 29,7x le temps réel sur i7-12700KF (RTF 0,033) ;
  - environ 17x sur i7-4790 ;
  - échantillons YouTube : 20,3x en anglais, 18,6x en espagnol.

  — [groxaxo/parakeet-tdt-0.6b-v3-fastapi-openai](https://github.com/groxaxo/parakeet-tdt-0.6b-v3-fastapi-openai)
- sherpa-onnx fournit `sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8` (encodeur, décodeur et joiner séparés), en mode offline. — [sherpa NeMo transducer models](https://csukuangfj.github.io/sherpa/onnx/pretrained_models/offline-transducer/nemo-transducer-models.html)

### Inferences
- Sur un i5/i7 de portable, Parakeet v3 int8 devrait tourner autour de 8 à 20x le temps réel. Un énoncé de 5 s serait alors transcrit en environ 0,25 à 0,6 s, ce qui respecte l'objectif de moins d'1 s après la fin de parole avec un VAD de fin d'énoncé. RAM probable : environ 1 à 2 Go en int8 (estimation).
- Canary-1B-v2 est le plus précis en français (MLS ≈ 3,4 %), mais environ 4 à 5 fois plus lent que Parakeet sur CPU (8x contre 36x sur 9800X3D). Il conviendrait à la dictée, moins au live.

### Gaps
- Aucun benchmark sur CPU de portable trouvé. Pas de WER Common Voice fr ni de WER Québec pour Parakeet v3.
- La RAM mesurée en int8 n'est pas documentée.

## 4. Kyutai STT (stt-1b-en_fr)

### Takeaway
C'est un vrai modèle streaming anglais/français de 1B paramètres, avec 0,5 s de délai et un VAD sémantique, très adapté à la conversation. En revanche, l'implémentation officielle vise le GPU (CUDA) ou Apple (MLX). Les voies CPU existent (WASM/candle, GGUF) mais leur vitesse n'est pas documentée.

### Cited Findings
- Caractéristiques : environ 1B paramètres, 0,5 s de délai, VAD sémantique.
- Implémentations : PyTorch, serveur Rust (websocket), MLX.
- Les compilations Rust documentées utilisent `--features cuda`. Aucun support CPU n'est mentionné.
- Référence GPU : un L40S sert 64 flux à 3x le temps réel.

— [kyutai-labs/delayed-streams-modeling](https://github.com/kyutai-labs/delayed-streams-modeling)
- Le dépôt `kyutai/stt-1b-en_fr-candle` existe. Une démo Rust/WASM (candle) fait tourner le modèle hors ligne sur CPU dans le navigateur, avec environ 950 Mo à télécharger, mais sans mesure de vitesse. Une conversion GGUF existe (Q4_K ≈ 636 Mo, pour CrispASR). — [kyutai collection](https://huggingface.co/collections/kyutai/speech-to-text), [efficient-nlp WASM demo](https://huggingface.co/spaces/efficient-nlp/wasm-streaming-speech/raw/main/index.html), [cstr/kyutai-stt-1b-GGUF](https://hf-767.pages.dev/cstr/kyutai-stt-1b-GGUF)
- Le VAD sémantique n'est disponible que dans le serveur Rust. — [kyutai collection / search](https://huggingface.co/kyutai/stt-1b-en_fr)

### Inferences
- Un modèle de 1B en streaming continu (12,5 trames/s) sur 4 à 8 cœurs de portable est risqué : il doit tenir le temps réel en permanence et monopoliserait le CPU. À tester avant de s'engager. Ce n'est pas un premier choix pour du CPU seul.

### Gaps
- Pas de RTF CPU publié. Pas de WER français trouvé (kyutai.org inaccessible).

## 5. sherpa-onnx streaming français ; Vosk

### Takeaway
Le seul modèle streaming français prêt à l'emploi dans sherpa-onnx est un Zipformer de 2023, signalé comme peu précis. Vosk (Kaldi) reste léger et vraiment streaming, mais sa qualité est inférieure à Whisper ou Parakeet. Il peut servir de solution de repli à très faible latence.

### Cited Findings
- `sherpa-onnx-streaming-zipformer-fr-2023-04-14` est une recette icefall de 2023. L'issue #3144 rapporte « beaucoup d'erreurs » avec la version int8, et aucune alternative streaming française récente n'est connue. — [shaojieli model](https://huggingface.co/shaojieli/sherpa-onnx-streaming-zipformer-fr-2023-04-14), [sherpa-onnx #3144](https://github.com/k2-fsa/sherpa-onnx/issues/3144)
- onnx-asr accepte les modèles Zipformer de Vosk 0.52 et plus. — [onnx-asr](https://github.com/istupakov/onnx-asr)

### Gaps
- Page des modèles Vosk inaccessible (alphacephei.com bloqué). Les WER de vosk-model-fr-0.22 et vosk-model-small-fr ne sont pas vérifiés dans cette session.

## 6. Voxtral (Mistral) et autres modèles 2025–2026

### Takeaway
Voxtral Mini 4B Realtime (Apache 2.0, février 2026) est streaming, avec un délai réglable et 6,42 % de WER FLEURS en français à 480 ms. Mais 4B paramètres en streaming sur CPU de portable est peu réaliste, et le support officiel est vLLM sur GPU. Cohere Transcribe (2B, mars 2026, français inclus) tourne sur CPU mais lentement. Moonshine n'a pas de modèle français officiel.

### Cited Findings
- Voxtral Realtime :
  - FLEURS à 480 ms : 6,42 % en français, 4,90 % en anglais, 8,72 % en moyenne sur 13 langues (5,90 % pour la version offline).
  - Délai réglable de 80 à 1200 ms par pas de 80 ms, plus 2400 ms.

  — [vLLM recipe](https://recipes.vllm.ai/mistralai/Voxtral-Mini-4B-Realtime-2602), [mlx-community card](https://huggingface.co/mlx-community/Voxtral-Mini-4B-Realtime-2602-4bit)
- Distribution de Voxtral Realtime :
  - Apache 2.0.
  - Support officiel vLLM uniquement ; GPU d'au moins 16 Go recommandé.
  - GGUF communautaires pour transcribe.cpp ; pas de llama.cpp.
  - Mistral recommande désormais « Voxtral Mini Transcribe Realtime 3 », et la version 2602 est dépréciée côté API.

  — [Mistral Voxtral Transcribe 2](https://mistral.ai/news/voxtral-transcribe-2), [handy-computer GGUF](https://huggingface.co/handy-computer/Voxtral-Mini-4B-Realtime-2602-gguf), [Mistral docs](https://docs.mistral.ai/models/voxtral-mini-transcribe-realtime)
- Voxtral-Mini-3B-2507 : WER MLS français ≈ 5,75 %. Un GGUF existe. — [arXiv 2509.14128](https://arxiv.org/pdf/2509.14128), [cstr GGUF](https://huggingface.co/cstr/voxtral-mini-3b-2507-GGUF)
- Cohere Transcribe 03-2026 : 14 langues dont le français, 2B paramètres (une page indique 5B). Poids sur demande d'accès (gated). Quantifiés communautaires :

  | Format | Taille | RAM au pic | RTF sur CPU M1 |
  |---|---|---|---|
  | fp16 | 4,14 Go | 5,12 Go | 0,26 |
  | q8_0 | 2,42 Go | 3,42 Go | 0,32 |
  | q4_k | 1,51 Go | 2,49 Go | 0,25 |

  Autre mesure : 4,3x le temps réel sur CPU AMD 4750U. — [HF blog](https://huggingface.co/blog/CohereLabs/cohere-transcribe-03-2026-release), [OpenASR quant](https://huggingface.co/OpenASR/cohere-transcribe-03-2026), [handy.computer](https://models.handy.computer/models/cohere-transcribe-03-2026)
- Moonshine : il n'y a pas de français officiel. « Flavors of Moonshine » couvre l'arabe, le chinois, le japonais, le coréen, l'ukrainien et le vietnamien. Il existe un fine-tune communautaire, Moonshine-Tiny-FR (27M paramètres), annoncé à 21,8 % de WER sur MLS contre environ 25 % pour whisper-tiny. — [arXiv 2509.02523](https://arxiv.org/abs/2509.02523), [Cornebidouil/moonshine-tiny-fr](https://b-61j.pages.dev/Cornebidouil/moonshine-tiny-fr)

### Inferences
- Cohere Transcribe, avec RTF environ 0,25 sur CPU et 2,5 à 3,5 Go de RAM, est un candidat sérieux pour la dictée si sa précision française se confirme. Il est trop lourd pour le live. Il faut vérifier sa licence (en principe Apache 2.0, non revérifié ici).

### Gaps
- Pas de WER français par langue pour Cohere Transcribe ni pour Voxtral Transcribe 3. Pas de mesure CPU x86 pour Voxtral Realtime.

## 7. Robustesse à l'accent québécois

### Takeaway
Tous les modèles grand public sont nettement moins bons en québécois qu'en français européen. Les scores FLEURS ou Common Voice prédisent mal la performance en québécois, et le fine-tuning aide beaucoup. Je n'ai pas récupéré de classement chiffré des 24 modèles testés.

### Cited Findings
- Serrand, Boulianne et Morsli (Interspeech 2025) ont testé 24 modèles sur CommissionsQC (québécois spontané), dont whisper-large-v3, whisper-large-v3-turbo et whisper-large-v3-french. Les auteurs écrivent que les résultats publiés sur FLEURS ou Common Voice « are not good predictors » de la performance sur CommissionsQC. — [arXiv 2508.21193](https://arxiv.org/html/2508.21193v1), [ISCA](https://www.isca-archive.org/interspeech_2025/serrand25_interspeech.html)
- Zhang et al. trouvent un écart important entre le WER zero-shot de Whisper base/small en québécois et son WER français publié. Après fine-tuning, small atteint 19,5 % de WER moyen. — [JCAA](https://jcaa.caa-aca.ca/index.php/jcaa/article/view/4117)
- Fine-tune communautaire whisper-small-qc-fr : 49,0 % de WER pour small d'origine contre 37,9 % après fine-tuning, sur 100 énoncés seulement. — [Jeremy-p/whisper-small-qc-fr](https://huggingface.co/Jeremy-p/whisper-small-qc-fr)

### Gaps
- Le tableau de résultats de 2508.21193 n'a pas pu être lu (arXiv bloqué). On ne sait pas lequel de Whisper, Canary/Parakeet ou d'autres gagne en québécois.

## 8. Quasi-streaming avec des modèles non streaming

### Takeaway
whisper_streaming (LocalAgreement-2) affiche environ 3,3 s de latence, sur GPU. Son auteur le déclare dépassé au profit de SimulStreaming. Sur CPU, pour une conversation, le plus efficace est un VAD de fin d'énoncé (Silero) suivi d'une transcription complète du segment par un modèle rapide comme Parakeet v3 int8.

### Cited Findings
- whisper_streaming :
  - 3,3 s de latence sur de la parole longue non segmentée ;
  - politique LocalAgreement-n (texte confirmé après 2 itérations concordantes) ;
  - `--min-chunk-size` réglable ; `--vac` recommandé (nécessite torch) ;
  - backends faster-whisper, whisper_timestamped, openai-api et mlx ;
  - le README le décrit comme dépassé en 2025, remplacé par SimulStreaming (licence MIT).

  — [ufal/whisper_streaming](https://github.com/ufal/whisper_streaming)

### Inferences
- Latence attendue avec VAD + Parakeet int8 sur CPU de portable : environ 0,3 à 0,5 s de silence de fin pour le VAD, plus 0,2 à 0,6 s d'inférence pour un énoncé de 3 à 8 s. Total : environ 0,5 à 1,1 s, compatible avec l'objectif d'1 s.
- Avec faster-whisper small int8 : environ 0,5 à 2 s d'inférence. Avec turbo : 1 à 4 s.
- LocalAgreement réinfère à chaque morceau d'audio, ce qui multiplie la charge CPU. C'est à éviter sur un portable déjà partagé avec la pile agent.

### Gaps
- Pas de mesure CPU publiée pour WhisperLive ni SimulStreaming.
