/**
 * Live Video Downloader Internationalization (i18n) Engine
 * Multi-language support across 10 major global languages.
 * Automatic browser detection, localStorage persistence, and live DOM translation.
 */

const I18N_STORAGE_KEY = 'streamvault_lang';

const translations = {
  en: {
    // Nav & Meta
    nav_downloader: 'Downloader',
    nav_about: 'About',
    nav_contact: 'Contact',
    nav_privacy: 'Privacy',
    nav_terms: 'Terms',
    badge_free: '100% Free • No Pop-ups',
    partner_sponsored: 'Sponsored Partner',
    
    // Hero & Form
    hero_title: 'Download video with sound',
    hero_subtitle: 'Paste any video, Short, Reel, or broadcast link from YouTube, Instagram, Facebook, X, TikTok, or Twitch. Save up to 4K or capture live streams with guaranteed sound.',
    input_label: 'Video or post link',
    input_placeholder: 'https://www.youtube.com/watch?v=... or Instagram, Facebook, X, TikTok, Twitch',
    btn_paste: 'Paste',
    btn_get_video: 'Get video',
    btn_getting_video: 'Connecting...',
    try_example: 'Try an example:',
    
    // Result Card
    choose_format: 'Choose format:',
    tab_video: 'Video (MP4)',
    tab_audio: 'Audio only (MP3 / M4A)',
    audio_included_headline: '✓ Includes Original Audio',
    audio_included_desc: 'Video and high-fidelity audio streams are merged on the fly so your MP4 has full sound.',
    audio_silent_headline: '🔇 No audio in source',
    audio_silent_desc: 'This source video was published without an audio track.',
    audio_only_headline: '🎵 Audio-Only Extraction',
    audio_only_desc: 'Extracts original synchronized audio as high-fidelity MP3 (320 kbps) or original AAC.',
    best_available: 'Best Available',
    with_sound: 'With Sound',
    silent_source: 'Silent Source',
    includes_audio: 'Includes audio',
    video_silent: 'Video only (Silent source)',
    btn_download_mp4: 'Download MP4',
    btn_download_mp3: 'Download MP3 (320 kbps)',
    btn_download_m4a: 'Download M4A Audio',
    btn_start_recording: 'Start recording',
    btn_copy_link: 'Copy direct link',
    btn_copied: 'Copied to clipboard!',
    btn_download_another: '+ Download another',
    
    // Trimming
    trim_heading: 'Clip a specific time segment (optional)',
    trim_start: 'Start time',
    trim_end: 'End time',
    trim_total: 'Total clip duration:',
    preset_full: 'Full Video',
    
    // Multi-video Carousel
    carousel_label: 'This post contains multiple videos. Select a clip to download:',
    clip_prefix: 'Clip',
    
    // Live Recording
    live_badge: '🔴 Live now',
    ready_badge: '● Ready to save',
    live_heading: 'Live broadcast recording in progress',
    live_desc: 'Your live stream is capturing on our servers. You can safely close this tab or return to this page anytime.',
    live_elapsed_label: 'Time elapsed',
    live_size_label: 'Recorded size',
    btn_stop_save: 'Stop and save',
    live_finalizing: 'Finalizing and verifying sound...',
    live_saved_success: '✓ Recording saved successfully!',
    live_saved_desc: 'Video finalized with original audio.',
    btn_download_saved: 'Download saved recording',
    
    // How It Works Facts
    facts_heading: 'How Live Video Downloader works',
    fact1_title: 'Original Audio Merged',
    fact1_desc: 'YouTube delivers HD video (1080p, 720p) and audio as separate tracks. Live Video Downloader merges them on the fly with FFmpeg so your downloaded MP4 always has full synchronized sound.',
    fact2_title: 'Direct Browser Streaming',
    fact2_desc: 'Downloads stream in real time straight to your device. You don\'t have to wait for large multi-gigabyte files to compile on a server queue.',
    fact3_title: 'Active Streams & Replays',
    fact3_desc: 'Seamlessly capture in-progress live broadcasts in the background or download completed replays at your chosen resolution with full audio.',
    fact4_title: 'Clean & Pop-up Free',
    fact4_desc: 'No deceptive download buttons, pop-ups, or spam redirects. No subscription paywalls locking 1080p quality behind "Pro" tiers.',
    
    // Footer
    footer_desc: 'An open, pop-up-free web utility for downloading public videos and streams with full synchronized audio.',
    footer_disclaimer: 'Live Video Downloader is an independent browser tool and is not affiliated with, authorized, or endorsed by YouTube, Google LLC, Twitch, or Meta.',
    footer_trust_legal: 'Trust & Legal',
    footer_dmca: 'DMCA / Copyright',
    footer_sitemap: 'Sitemap (XML)',
    footer_about_help: 'About & Help',
    footer_faq: 'Frequently Asked Questions',
    footer_health: 'System Health Status',
    footer_copyright: '© 2026 Live Video Downloader. All rights reserved. Intended for personal backup and educational use under fair use principles.',
    
    // Status messages
    msg_empty_url: 'Please enter or paste a video link.',
    msg_invalid_url: 'This link is from a platform that is not supported. Live Video Downloader supports YouTube, Instagram, Facebook, X/Twitter, TikTok, Twitch, and HLS streams.',
    msg_connecting_live: 'Connecting to live broadcast edge...'
  },

  es: {
    nav_downloader: 'Descargador',
    nav_about: 'Acerca de',
    nav_contact: 'Contacto',
    nav_privacy: 'Privacidad',
    nav_terms: 'Términos',
    badge_free: '100% Gratis • Sin Pop-ups',
    hero_title: 'Descarga videos con sonido',
    hero_subtitle: 'Pega cualquier enlace de video, Short, Reel o transmisión de YouTube, Instagram, Facebook, X, TikTok o Twitch. Guarda hasta en 4K o graba en vivo con audio garantizado.',
    input_label: 'Enlace del video o publicación',
    input_placeholder: 'https://www.youtube.com/watch?v=... o Instagram, Facebook, X, TikTok, Twitch',
    btn_paste: 'Pegar',
    btn_get_video: 'Obtener video',
    btn_getting_video: 'Conectando...',
    try_example: 'Prueba un ejemplo:',
    choose_format: 'Elegir formato:',
    tab_video: 'Video (MP4)',
    tab_audio: 'Solo audio (MP3 / M4A)',
    audio_included_headline: '✓ Incluye audio original',
    audio_included_desc: 'Las pistas de video y audio se combinan en tiempo real para que tu MP4 tenga sonido completo.',
    audio_silent_headline: '🔇 Sin audio en la fuente',
    audio_silent_desc: 'Este video de origen fue publicado sin pista de audio.',
    audio_only_headline: '🎵 Extracción solo de audio',
    audio_only_desc: 'Extrae audio sincronizado original como MP3 de alta fidelidad (320 kbps) o AAC original.',
    best_available: 'Mejor disponible',
    with_sound: 'Con sonido',
    silent_source: 'Fuente silenciosa',
    includes_audio: 'Incluye audio',
    video_silent: 'Solo video (Fuente silenciosa)',
    btn_download_mp4: 'Descargar MP4',
    btn_download_mp3: 'Descargar MP3 (320 kbps)',
    btn_download_m4a: 'Descargar audio M4A',
    btn_start_recording: 'Iniciar grabación',
    btn_copy_link: 'Copiar enlace directo',
    btn_copied: '¡Copiado al portapapeles!',
    btn_download_another: '+ Descargar otro',
    trim_heading: 'Recortar un segmento específico (opcional)',
    trim_start: 'Hora de inicio',
    trim_end: 'Hora de finalización',
    trim_total: 'Duración total del recorte:',
    preset_full: 'Video completo',
    carousel_label: 'Esta publicación contiene varios videos. Selecciona un clip para descargar:',
    clip_prefix: 'Clip',
    live_badge: '🔴 En vivo ahora',
    ready_badge: '● Listo para guardar',
    live_heading: 'Grabación de transmisión en curso',
    live_desc: 'Tu transmisión se está capturando en nuestros servidores. Puedes cerrar esta pestaña en cualquier momento.',
    live_elapsed_label: 'Tiempo transcurrido',
    live_size_label: 'Tamaño grabado',
    btn_stop_save: 'Detener y guardar',
    live_finalizing: 'Finalizando y verificando sonido...',
    live_saved_success: '✓ ¡Grabación guardada con éxito!',
    live_saved_desc: 'Video finalizado con audio original sincronizado.',
    btn_download_saved: 'Descargar grabación guardada',
    facts_heading: 'Cómo funciona Live Video Downloader',
    fact1_title: 'Audio original combinado',
    fact1_desc: 'YouTube entrega video HD y audio por separado. Live Video Downloader los combina al vuelo con FFmpeg para garantizar sonido completo.',
    fact2_title: 'Transmisión directa al navegador',
    fact2_desc: 'Las descargas se transmiten en tiempo real directamente a tu dispositivo sin largas colas de espera.',
    fact3_title: 'Transmisiones en vivo y repeticiones',
    fact3_desc: 'Captura transmisiones en vivo activas en segundo plano o descarga repeticiones finalizadas en la resolución elegida.',
    fact4_title: 'Limpio y sin pop-ups',
    fact4_desc: 'Sin botones falsos, ventanas emergentes ni muros de pago para desbloquear calidad 1080p o 4K.',
    footer_desc: 'Utilidad web abierta y sin anuncios para descargar videos públicos con audio sincronizado garantizado.',
    footer_disclaimer: 'Live Video Downloader es una herramienta independiente y no está afiliada ni respaldada por YouTube, Google LLC, Twitch o Meta.',
    footer_trust_legal: 'Confianza y Legal',
    footer_dmca: 'DMCA / Derechos de autor',
    footer_sitemap: 'Mapa del sitio (XML)',
    footer_about_help: 'Acerca de y Ayuda',
    footer_faq: 'Preguntas frecuentes',
    footer_health: 'Estado del sistema',
    footer_copyright: '© 2026 Live Video Downloader. Todos los derechos reservados.',
    msg_empty_url: 'Por favor, ingresa o pega un enlace de video.',
    msg_invalid_url: 'Este enlace es de una plataforma no compatible. Live Video Downloader admite YouTube, Instagram, Facebook, X, TikTok, Twitch y HLS.',
    msg_connecting_live: 'Conectando con la transmisión en vivo...'
  },

  hi: {
    nav_downloader: 'डाउनलोडर',
    nav_about: 'हमारे बारे में',
    nav_contact: 'संपर्क करें',
    nav_privacy: 'गोपनीयता',
    nav_terms: 'नियम व शर्तें',
    badge_free: '100% मुफ़्त • कोई पॉप-अप नहीं',
    hero_title: 'आवाज़ के साथ वीडियो डाउनलोड करें',
    hero_subtitle: 'YouTube, Instagram, Facebook, X, TikTok या Twitch से कोई भी वीडियो, Short, Reel या लाइव स्ट्रीम लिंक पेस्ट करें। 4K तक डाउनलोड करें।',
    input_label: 'वीडियो या पोस्ट लिंक',
    input_placeholder: 'https://www.youtube.com/watch?v=... या Instagram, Facebook, X, TikTok, Twitch',
    btn_paste: 'पेस्ट करें',
    btn_get_video: 'वीडियो प्राप्त करें',
    btn_getting_video: 'कनेक्ट हो रहा है...',
    try_example: 'उदाहरण आज़माएं:',
    choose_format: 'फॉर्मेट चुनें:',
    tab_video: 'वीडियो (MP4)',
    tab_audio: 'केवल ऑडियो (MP3 / M4A)',
    audio_included_headline: '✓ मूल ऑडियो शामिल है',
    audio_included_desc: 'वीडियो और उच्च-गुणवत्ता वाले ऑडियो को एक साथ मिलाया जाता है ताकि आपके MP4 में पूरी आवाज़ हो।',
    audio_silent_headline: '🔇 स्रोत में कोई ऑडियो नहीं',
    audio_silent_desc: 'यह मूल वीडियो बिना किसी ऑडियो ट्रैक के प्रकाशित किया गया था।',
    audio_only_headline: '🎵 केवल ऑडियो निष्कर्षण',
    audio_only_desc: 'उच्च-गुणवत्ता MP3 (320 kbps) या मूल AAC के रूप में ऑडियो निकालें।',
    best_available: 'सर्वोत्तम उपलब्ध',
    with_sound: 'ध्वनि के साथ',
    silent_source: 'मौन स्रोत',
    includes_audio: 'ऑडियो शामिल है',
    video_silent: 'केवल वीडियो (मौन स्रोत)',
    btn_download_mp4: 'MP4 डाउनलोड करें',
    btn_download_mp3: 'MP3 डाउनलोड करें (320 kbps)',
    btn_download_m4a: 'M4A ऑडियो डाउनलोड करें',
    btn_start_recording: 'रिकॉर्डिंग शुरू करें',
    btn_copy_link: 'सीधा लिंक कॉपी करें',
    btn_copied: 'क्लिपबोर्ड पर कॉपी किया गया!',
    btn_download_another: '+ दूसरा डाउनलोड करें',
    trim_heading: 'एक विशिष्ट समय खंड क्लिप करें (वैकल्पिक)',
    trim_start: 'शुरू का समय',
    trim_end: 'समाप्ति समय',
    trim_total: 'कुल क्लिप अवधि:',
    preset_full: 'पूरा वीडियो',
    carousel_label: 'इस पोस्ट में कई वीडियो हैं। डाउनलोड करने के लिए एक क्लिप चुनें:',
    clip_prefix: 'क्लिप',
    live_badge: '🔴 अभी लाइव है',
    ready_badge: '● सहेजने के लिए तैयार',
    live_heading: 'लाइव प्रसारण रिकॉर्डिंग जारी है',
    live_desc: 'आपका लाइव स्ट्रीम हमारे सर्वर पर कैप्चर हो रहा है। आप इस टैब को कभी भी सुरक्षित रूप से बंद कर सकते हैं।',
    live_elapsed_label: 'बीता हुआ समय',
    live_size_label: 'रिकॉर्ड किया गया आकार',
    btn_stop_save: 'रोकें और सहेजें',
    live_finalizing: 'अंतिम रूप दिया जा रहा है और ध्वनि जांची जा रही है...',
    live_saved_success: '✓ रिकॉर्डिंग सफलतापूर्वक सहेजी गई!',
    live_saved_desc: 'मूल ऑडियो के साथ वीडियो तैयार है।',
    btn_download_saved: 'सहेजी गई रिकॉर्डिंग डाउनलोड करें',
    facts_heading: 'Live Video Downloader कैसे काम करता है',
    fact1_title: 'मूल ऑडियो विलय',
    fact1_desc: 'YouTube HD वीडियो और ऑडियो अलग-अलग ट्रैक में देता है। Live Video Downloader उन्हें FFmpeg से मिलाता है ताकि पूरी आवाज़ मिले।',
    fact2_title: 'सीधे ब्राउज़र में स्ट्रीमिंग',
    fact2_desc: 'डाउनलोड बिना सर्वर कतार में रुके सीधे आपके डिवाइस पर रीयल-टाइम में स्ट्रीम होते हैं।',
    fact3_title: 'लाइव स्ट्रीम और रीप्ले',
    fact3_desc: 'बैकग्राउंड में लाइव प्रसारण रिकॉर्ड करें या समाप्त रीप्ले को अपनी पसंद के रिज़ॉल्यूशन में डाउनलोड करें।',
    fact4_title: 'स्वच्छ और पॉप-अप मुक्त',
    fact4_desc: 'कोई भ्रामक बटन या पॉप-अप नहीं। 1080p या 4K के लिए कोई सशुल्क सदस्यता नहीं।',
    footer_desc: 'सार्वजनिक वीडियो और स्ट्रीम को पूर्ण ऑडियो के साथ डाउनलोड करने के लिए एक खुला, विज्ञापन-मुक्त टूल।',
    footer_disclaimer: 'Live Video Downloader एक स्वतंत्र टूल है और यह YouTube, Google, Twitch या Meta से संबद्ध नहीं है।',
    footer_trust_legal: 'भरोसा और कानूनी',
    footer_dmca: 'DMCA / कॉपीराइट',
    footer_sitemap: 'साइटमैप (XML)',
    footer_about_help: 'हमारे बारे में और सहायता',
    footer_faq: 'अक्सर पूछे जाने वाले सवाल',
    footer_health: 'सिस्टम स्थिति',
    footer_copyright: '© 2026 Live Video Downloader. सर्वाधिकार सुरक्षित।',
    msg_empty_url: 'कृपया एक वीडियो लिंक दर्ज करें या पेस्ट करें।',
    msg_invalid_url: 'यह लिंक असमर्थित प्लेटफ़ॉर्म से है। Live Video Downloader YouTube, Instagram, Facebook, X, TikTok और Twitch का समर्थन करता है।',
    msg_connecting_live: 'लाइव प्रसारण से कनेक्ट हो रहा है...'
  },

  pt: {
    nav_downloader: 'Baixador',
    nav_about: 'Sobre',
    nav_contact: 'Contato',
    nav_privacy: 'Privacidade',
    nav_terms: 'Termos',
    badge_free: '100% Grátis • Sem Pop-ups',
    hero_title: 'Baixar vídeo com áudio',
    hero_subtitle: 'Cole qualquer link de vídeo, Short, Reel ou transmissão do YouTube, Instagram, Facebook, X, TikTok ou Twitch. Salve em até 4K ou grave transmissões ao vivo.',
    input_label: 'Link do vídeo ou post',
    input_placeholder: 'https://www.youtube.com/watch?v=... ou Instagram, Facebook, X, TikTok, Twitch',
    btn_paste: 'Colar',
    btn_get_video: 'Obter vídeo',
    btn_getting_video: 'Conectando...',
    try_example: 'Experimente um exemplo:',
    choose_format: 'Escolher formato:',
    tab_video: 'Vídeo (MP4)',
    tab_audio: 'Apenas áudio (MP3 / M4A)',
    audio_included_headline: '✓ Inclui áudio original',
    audio_included_desc: 'Os fluxos de vídeo e áudio são mesclados na hora para que seu MP4 tenha som completo.',
    audio_silent_headline: '🔇 Sem áudio na fonte',
    audio_silent_desc: 'Este vídeo foi publicado originalmente sem faixa de áudio.',
    audio_only_headline: '🎵 Extração de áudio',
    audio_only_desc: 'Extrai o áudio original sincronizado como MP3 de alta fidelidade (320 kbps) ou AAC original.',
    best_available: 'Melhor disponível',
    with_sound: 'Com som',
    silent_source: 'Fonte silenciosa',
    includes_audio: 'Inclui áudio',
    video_silent: 'Apenas vídeo (Fonte silenciosa)',
    btn_download_mp4: 'Baixar MP4',
    btn_download_mp3: 'Baixar MP3 (320 kbps)',
    btn_download_m4a: 'Baixar áudio M4A',
    btn_start_recording: 'Iniciar gravação',
    btn_copy_link: 'Copiar link direto',
    btn_copied: 'Copiado para a área de transferência!',
    btn_download_another: '+ Baixar outro',
    trim_heading: 'Cortar um segmento específico (opcional)',
    trim_start: 'Início',
    trim_end: 'Fim',
    trim_total: 'Duração total do clipe:',
    preset_full: 'Vídeo completo',
    carousel_label: 'Esta publicação contém vários vídeos. Selecione um clipe:',
    clip_prefix: 'Clipe',
    live_badge: '🔴 Ao vivo agora',
    ready_badge: '● Pronto para salvar',
    live_heading: 'Gravação ao vivo em andamento',
    live_desc: 'Sua transmissão está sendo capturada em nossos servidores. Você pode fechar esta aba com segurança.',
    live_elapsed_label: 'Tempo decorrido',
    live_size_label: 'Tamanho gravado',
    btn_stop_save: 'Parar e salvar',
    live_finalizing: 'Finalizando e verificando som...',
    live_saved_success: '✓ Gravação salva com sucesso!',
    live_saved_desc: 'Vídeo finalizado com áudio sincronizado.',
    btn_download_saved: 'Baixar gravação salva',
    facts_heading: 'Como o Live Video Downloader funciona',
    fact1_title: 'Áudio original mesclado',
    fact1_desc: 'O YouTube entrega vídeo HD e áudio separados. O Live Video Downloader junta ambos na hora com FFmpeg para garantir som nítido.',
    fact2_title: 'Streaming direto no navegador',
    fact2_desc: 'Os downloads vão direto para o seu dispositivo em tempo real sem filas no servidor.',
    fact3_title: 'Transmissões ao vivo e reprises',
    fact3_desc: 'Grave transmissões ao vivo em segundo plano ou baixe reprises na qualidade desejada.',
    fact4_title: 'Limpo e sem pop-ups',
    fact4_desc: 'Sem anúncios abusivos, botões falsos ou assinaturas Pro para liberar 1080p ou 4K.',
    footer_desc: 'Ferramenta web aberta e gratuita para baixar vídeos e transmissões públicas com som garantido.',
    footer_disclaimer: 'O Live Video Downloader é uma ferramenta independente e não possui vínculo com YouTube, Google, Twitch ou Meta.',
    footer_trust_legal: 'Confiança e Legal',
    footer_dmca: 'DMCA / Direitos autorais',
    footer_sitemap: 'Mapa do site (XML)',
    footer_about_help: 'Sobre e Ajuda',
    footer_faq: 'Perguntas frequentes',
    footer_health: 'Status do sistema',
    footer_copyright: '© 2026 Live Video Downloader. Todos os direitos reservados.',
    msg_empty_url: 'Por favor, insira ou cole um link de vídeo.',
    msg_invalid_url: 'Link de plataforma não suportada. Suportamos YouTube, Instagram, Facebook, X, TikTok e Twitch.',
    msg_connecting_live: 'Conectando à transmissão ao vivo...'
  },

  fr: {
    nav_downloader: 'Téléchargeur',
    nav_about: 'À propos',
    nav_contact: 'Contact',
    nav_privacy: 'Confidentialité',
    nav_terms: 'Conditions',
    badge_free: '100% Gratuit • Sans pop-up',
    hero_title: 'Télécharger des vidéos avec le son',
    hero_subtitle: 'Collez un lien de vidéo, Short, Reel ou live depuis YouTube, Instagram, Facebook, X, TikTok ou Twitch. Téléchargez jusqu\'en 4K ou enregistrez les directs.',
    input_label: 'Lien de la vidéo ou publication',
    input_placeholder: 'https://www.youtube.com/watch?v=... ou Instagram, Facebook, X, TikTok, Twitch',
    btn_paste: 'Coller',
    btn_get_video: 'Obtenir la vidéo',
    btn_getting_video: 'Connexion...',
    try_example: 'Essayer un exemple :',
    choose_format: 'Choisir le format :',
    tab_video: 'Vidéo (MP4)',
    tab_audio: 'Audio seul (MP3 / M4A)',
    audio_included_headline: '✓ Audio original inclus',
    audio_included_desc: 'Les flux vidéo et audio haute fidélité sont fusionnés à la volée pour un MP4 avec un son complet.',
    audio_silent_headline: '🔇 Pas d\'audio dans la source',
    audio_silent_desc: 'Cette vidéo source a été publiée sans piste sonore.',
    audio_only_headline: '🎵 Extraction audio seule',
    audio_only_desc: 'Extrayez l\'audio original en MP3 haute fidélité (320 kbps) ou en AAC original.',
    best_available: 'Meilleure disponible',
    with_sound: 'Avec son',
    silent_source: 'Source muette',
    includes_audio: 'Audio inclus',
    video_silent: 'Vidéo seule (Source muette)',
    btn_download_mp4: 'Télécharger MP4',
    btn_download_mp3: 'Télécharger MP3 (320 kbps)',
    btn_download_m4a: 'Télécharger audio M4A',
    btn_start_recording: 'Démarrer l\'enregistrement',
    btn_copy_link: 'Copier le lien direct',
    btn_copied: 'Copié dans le presse-papiers !',
    btn_download_another: '+ Télécharger un autre',
    trim_heading: 'Découper un extrait (optionnel)',
    trim_start: 'Début',
    trim_end: 'Fin',
    trim_total: 'Durée totale du clip :',
    preset_full: 'Vidéo complète',
    carousel_label: 'Cette publication contient plusieurs vidéos. Sélectionnez un clip :',
    clip_prefix: 'Clip',
    live_badge: '🔴 En direct',
    ready_badge: '● Prêt à enregistrer',
    live_heading: 'Enregistrement en direct en cours',
    live_desc: 'Votre flux direct est capturé sur nos serveurs. Vous pouvez fermer cet onglet en toute sécurité.',
    live_elapsed_label: 'Temps écoulé',
    live_size_label: 'Taille enregistrée',
    btn_stop_save: 'Arrêter et enregistrer',
    live_finalizing: 'Finalisation et vérification du son...',
    live_saved_success: '✓ Enregistrement réussi !',
    live_saved_desc: 'Vidéo finalisée avec le son d\'origine.',
    btn_download_saved: 'Télécharger l\'enregistrement',
    facts_heading: 'Comment fonctionne Live Video Downloader',
    fact1_title: 'Audio original fusionné',
    fact1_desc: 'YouTube sépare vidéo HD et audio. Live Video Downloader les fusionne instantanément avec FFmpeg pour garantir un son parfait.',
    fact2_title: 'Streaming direct dans le navigateur',
    fact2_desc: 'Les téléchargements s\'effectuent en direct sur votre appareil sans longue attente sur serveur.',
    fact3_title: 'Diffusions en direct et rediffusions',
    fact3_desc: 'Enregistrez des directs en arrière-plan ou téléchargez des rediffusions dans la résolution de votre choix.',
    fact4_title: 'Propre et sans pop-up',
    fact4_desc: 'Aucun faux bouton ni abonnement payant pour débloquer la qualité 1080p ou 4K.',
    footer_desc: 'Utilitaire web gratuit et ouvert pour télécharger des vidéos publiques avec son synchronisé.',
    footer_disclaimer: 'Live Video Downloader est un outil indépendant et n\'est pas affilié à YouTube, Google, Twitch ou Meta.',
    footer_trust_legal: 'Confiance et Légal',
    footer_dmca: 'DMCA / Droits d\'auteur',
    footer_sitemap: 'Plan du site (XML)',
    footer_about_help: 'À propos et Aide',
    footer_faq: 'Questions fréquentes',
    footer_health: 'État du système',
    footer_copyright: '© 2026 Live Video Downloader. Tous droits réservés.',
    msg_empty_url: 'Veuillez saisir ou coller un lien de vidéo.',
    msg_invalid_url: 'Plateforme non prise en charge. Live Video Downloader supporte YouTube, Instagram, Facebook, X, TikTok et Twitch.',
    msg_connecting_live: 'Connexion au flux en direct...'
  },

  de: {
    nav_downloader: 'Downloader',
    nav_about: 'Über uns',
    nav_contact: 'Kontakt',
    nav_privacy: 'Datenschutz',
    nav_terms: 'AGB',
    badge_free: '100% Kostenlos • Keine Pop-ups',
    hero_title: 'Videos mit Ton herunterladen',
    hero_subtitle: 'Fügen Sie einen Video-, Short-, Reel- oder Stream-Link von YouTube, Instagram, Facebook, X, TikTok oder Twitch ein. Bis zu 4K mit garantiertem Ton.',
    input_label: 'Video- oder Beitragslink',
    input_placeholder: 'https://www.youtube.com/watch?v=... oder Instagram, Facebook, X, TikTok, Twitch',
    btn_paste: 'Einfügen',
    btn_get_video: 'Video laden',
    btn_getting_video: 'Verbinde...',
    try_example: 'Beispiel ausprobieren:',
    choose_format: 'Format wählen:',
    tab_video: 'Video (MP4)',
    tab_audio: 'Nur Audio (MP3 / M4A)',
    audio_included_headline: '✓ Original-Ton enthalten',
    audio_included_desc: 'Video- und Audiostreams werden in Echtzeit zusammengeführt, sodass Ihr MP4 vollen Sound hat.',
    audio_silent_headline: '🔇 Kein Ton in der Quelle',
    audio_silent_desc: 'Dieses Quellvideo wurde ohne Audiospur veröffentlicht.',
    audio_only_headline: '🎵 Reines Audio extrahieren',
    audio_only_desc: 'Extrahiert die Audiospur als hochwertige MP3 (320 kbps) oder Original-AAC.',
    best_available: 'Beste verfügbare',
    with_sound: 'Mit Ton',
    silent_source: 'Stumme Quelle',
    includes_audio: 'Enthält Ton',
    video_silent: 'Nur Video (Stumme Quelle)',
    btn_download_mp4: 'MP4 herunterladen',
    btn_download_mp3: 'MP3 herunterladen (320 kbps)',
    btn_download_m4a: 'M4A Audio herunterladen',
    btn_start_recording: 'Aufnahme starten',
    btn_copy_link: 'Direktlink kopieren',
    btn_copied: 'In die Zwischenablage kopiert!',
    btn_download_another: '+ Weiteres Video',
    trim_heading: 'Zeitsegment zuschneiden (optional)',
    trim_start: 'Startzeit',
    trim_end: 'Endzeit',
    trim_total: 'Gesamtdauer des Clips:',
    preset_full: 'Ganzes Video',
    carousel_label: 'Dieser Beitrag enthält mehrere Videos. Wählen Sie einen Clip:',
    clip_prefix: 'Clip',
    live_badge: '🔴 Jetzt live',
    ready_badge: '● Bereit zum Speichern',
    live_heading: 'Live-Aufnahme läuft',
    live_desc: 'Der Stream wird auf unseren Servern aufgezeichnet. Sie können diesen Tab jederzeit schließen.',
    live_elapsed_label: 'Verstrichene Zeit',
    live_size_label: 'Aufgezeichnete Größe',
    btn_stop_save: 'Stoppen und speichern',
    live_finalizing: 'Finalisiere und prüfe Ton...',
    live_saved_success: '✓ Aufnahme erfolgreich gespeichert!',
    live_saved_desc: 'Video mit synchronisiertem Originalton fertiggestellt.',
    btn_download_saved: 'Gespeicherte Aufnahme herunterladen',
    facts_heading: 'So funktioniert Live Video Downloader',
    fact1_title: 'Originalton zusammengeführt',
    fact1_desc: 'YouTube liefert HD-Video und Ton separat. Live Video Downloader verbindet beide mit FFmpeg für garantierten Stereoklang.',
    fact2_title: 'Direktes Browser-Streaming',
    fact2_desc: 'Downloads streamen direkt in Echtzeit auf Ihr Gerät – ohne langes Warten in Server-Warteschlangen.',
    fact3_title: 'Live-Streams und Wiederholungen',
    fact3_desc: 'Nehmen Sie laufende Live-Sendungen auf oder laden Sie beendete Streams in bester Auflösung herunter.',
    fact4_title: 'Sauber & ohne Pop-ups',
    fact4_desc: 'Keine falschen Download-Buttons, Pop-ups oder Abonnements für 1080p und 4K.',
    footer_desc: 'Kostenloses, werbefreies Web-Tool zum Herunterladen öffentlicher Videos mit vollem Ton.',
    footer_disclaimer: 'Live Video Downloader ist ein unabhängiges Tool und steht in keiner Verbindung zu YouTube, Google, Twitch oder Meta.',
    footer_trust_legal: 'Vertrauen & Rechtliches',
    footer_dmca: 'DMCA / Urheberrecht',
    footer_sitemap: 'Seitenübersicht (XML)',
    footer_about_help: 'Über uns & Hilfe',
    footer_faq: 'Häufig gestellte Fragen',
    footer_health: 'Systemstatus',
    footer_copyright: '© 2026 Live Video Downloader. Alle Rechte vorbehalten.',
    msg_empty_url: 'Bitte geben Sie einen Videolink ein.',
    msg_invalid_url: 'Nicht unterstützte Plattform. Live Video Downloader unterstützt YouTube, Instagram, Facebook, X, TikTok und Twitch.',
    msg_connecting_live: 'Verbinde mit Live-Übertragung...'
  },

  ar: {
    nav_downloader: 'أداة التحميل',
    nav_about: 'عن الموقع',
    nav_contact: 'اتصل بنا',
    nav_privacy: 'الخصوصية',
    nav_terms: 'الشروط',
    badge_free: '100% مجاني • بدون نوافذ منبثقة',
    hero_title: 'تحميل الفيديو مع الصوت الأصلي',
    hero_subtitle: 'الصق أي رابط فيديو أو Short أو Reel أو بث مباشر من YouTube أو Instagram أو Facebook أو X أو TikTok أو Twitch بدقة تصل إلى 4K.',
    input_label: 'رابط الفيديو أو المنشور',
    input_placeholder: 'https://www.youtube.com/watch?v=... أو Instagram أو Facebook أو X أو TikTok أو Twitch',
    btn_paste: 'لصق',
    btn_get_video: 'جلب الفيديو',
    btn_getting_video: 'جارٍ الاتصال...',
    try_example: 'جرب مثالاً:',
    choose_format: 'اختر التنسيق:',
    tab_video: 'فيديو (MP4)',
    tab_audio: 'صوت فقط (MP3 / M4A)',
    audio_included_headline: '✓ يتضمن الصوت الأصلي',
    audio_included_desc: 'يتم دمج مسارات الفيديو والصوت عالية الدقة مباشرة لضمان الحصول على ملف MP4 بصوت كامل.',
    audio_silent_headline: '🔇 لا يوجد صوت في المصدر',
    audio_silent_desc: 'تم نشر هذا الفيديو الأصلي بدون مسار صوتي.',
    audio_only_headline: '🎵 استخراج الصوت فقط',
    audio_only_desc: 'استخراج الصوت الأصلي المتزامن كملف MP3 عالي الجودة (320 كيلوبت/ثانية) أو AAC أصلي.',
    best_available: 'أفضل جودة متاحة',
    with_sound: 'مع الصوت',
    silent_source: 'مصدر صامت',
    includes_audio: 'يتضمن الصوت',
    video_silent: 'فيديو فقط (مصدر صامت)',
    btn_download_mp4: 'تحميل MP4',
    btn_download_mp3: 'تحميل MP3 (320 kbps)',
    btn_download_m4a: 'تحميل صوت M4A',
    btn_start_recording: 'بدء التسجيل',
    btn_copy_link: 'نسخ الرابط المباشر',
    btn_copied: 'تم النسخ إلى الحافظة!',
    btn_download_another: '+ تحميل فيديو آخر',
    trim_heading: 'قص مقطع زمني محدد (اختياري)',
    trim_start: 'وقت البدء',
    trim_end: 'وقت الانتهاء',
    trim_total: 'المدة الإجمالية للمقطع:',
    preset_full: 'الفيديو كاملاً',
    carousel_label: 'يحتوي هذا المنشور على عدة مقاطع فيديو. حدد مقطعاً للتحميل:',
    clip_prefix: 'مقطع',
    live_badge: '🔴 بث مباشر الآن',
    ready_badge: '● جاهز للحفظ',
    live_heading: 'تسجيل البث المباشر قيد التقدم',
    live_desc: 'يتم تسجيل البث المباشر على خوادمنا. يمكنك إغلاق هذه الصفحة بأمان في أي وقت.',
    live_elapsed_label: 'الوقت المنقضي',
    live_size_label: 'الحجم المسجل',
    btn_stop_save: 'إيقاف وحفظ',
    live_finalizing: 'جارٍ الإنهاء والتحقق من الصوت...',
    live_saved_success: '✓ تم حفظ التسجيل بنجاح!',
    live_saved_desc: 'تم تجهيز الفيديو مع الصوت الأصلي المتزامن.',
    btn_download_saved: 'تحميل التسجيل المحفوظ',
    facts_heading: 'كيف يعمل Live Video Downloader',
    fact1_title: 'دمج الصوت الأصلي',
    fact1_desc: 'يوفر يوتيوب الفيديو عالي الدقة والصوت بشكل منفصل. يقوم Live Video Downloader بدمجهما فورياً لضمان صوت واضح.',
    fact2_title: 'بث مباشر للمتصفح',
    fact2_desc: 'يتم تنزيل الملفات في الوقت الفعلي مباشرة إلى جهازك دون طوابير انتظار.',
    fact3_title: 'بثوث مباشرة وإعادة تشغيل',
    fact3_desc: 'سجل البثوث المباشرة في الخلفية أو حمل التسجيلات الكاملة بالجودة التي تختارها.',
    fact4_title: 'نظيف وخالٍ من النوافذ المنبثقة',
    fact4_desc: 'لا توجد إعلانات منبثقة أو اشتراكات مدفوعة لتحميل دقة 1080p أو 4K.',
    footer_desc: 'أداة ويب مجانية مفتوحة لتحميل الفيديوهات والبثوث العامة مع صوت متزامن ومضمون.',
    footer_disclaimer: 'Live Video Downloader أداة مستقلة وليست تابعة لـ YouTube أو Google أو Twitch أو Meta.',
    footer_trust_legal: 'الثقة والقانونية',
    footer_dmca: 'DMCA / حقوق النشر',
    footer_sitemap: 'خريطة الموقع (XML)',
    footer_about_help: 'حول والمساعدة',
    footer_faq: 'الأسئلة الشائعة',
    footer_health: 'حالة النظام',
    footer_copyright: '© 2026 Live Video Downloader. جميع الحقوق محفوظة.',
    msg_empty_url: 'يرجى إدخال أو لصق رابط فيديو.',
    msg_invalid_url: 'هذا الرابط من منصة غير مدعومة. يدعم Live Video Downloader كلاً من YouTube وInstagram وFacebook وX وTikTok وTwitch.',
    msg_connecting_live: 'جارٍ الاتصال بالبث المباشر...'
  },

  ja: {
    nav_downloader: 'ダウンローダー',
    nav_about: '概要',
    nav_contact: 'お問い合わせ',
    nav_privacy: 'プライバシー',
    nav_terms: '利用規約',
    badge_free: '完全無料 • ポップアップなし',
    hero_title: '音声付きで動画をダウンロード',
    hero_subtitle: 'YouTube、Instagram、Facebook、X、TikTok、Twitchの動画、Shorts、リール、配信リンクを貼り付け。最大4K品質で保存できます。',
    input_label: '動画または投稿リンク',
    input_placeholder: 'https://www.youtube.com/watch?v=... または Instagram、Facebook、X、TikTok、Twitch',
    btn_paste: '貼り付け',
    btn_get_video: '動画を取得',
    btn_getting_video: '接続中...',
    try_example: '例を試す:',
    choose_format: '形式を選択:',
    tab_video: '動画 (MP4)',
    tab_audio: '音声のみ (MP3 / M4A)',
    audio_included_headline: '✓ オリジナル音声付き',
    audio_included_desc: '動画と高品質音声を自動合成して完全な音声付きMP4を提供します。',
    audio_silent_headline: '🔇 ソースに音声がありません',
    audio_silent_desc: 'この元の動画は音声トラックなしで公開されています。',
    audio_only_headline: '🎵 音声のみ抽出',
    audio_only_desc: '高音質MP3（320 kbps）または元のAAC形式で音声を抽出します。',
    best_available: '最高画質',
    with_sound: '音声付き',
    silent_source: '無音ソース',
    includes_audio: '音声あり',
    video_silent: '動画のみ（無音）',
    btn_download_mp4: 'MP4をダウンロード',
    btn_download_mp3: 'MP3をダウンロード (320 kbps)',
    btn_download_m4a: 'M4A音声をダウンロード',
    btn_start_recording: '録画を開始',
    btn_copy_link: '直接リンクをコピー',
    btn_copied: 'クリップボードにコピーしました！',
    btn_download_another: '+ 別の動画をダウンロード',
    trim_heading: '特定の時間を切り抜き（オプション）',
    trim_start: '開始時間',
    trim_end: '終了時間',
    trim_total: '合計時間:',
    preset_full: '動画全体',
    carousel_label: 'この投稿には複数の動画が含まれています。保存するクリップを選択:',
    clip_prefix: 'クリップ',
    live_badge: '🔴 ライブ配信中',
    ready_badge: '● 保存準備完了',
    live_heading: 'ライブ録画を実行中',
    live_desc: 'ライブ配信をサーバー上で録画しています。このタブはいつでも安全に閉じることができます。',
    live_elapsed_label: '経過時間',
    live_size_label: '録画サイズ',
    btn_stop_save: '停止して保存',
    live_finalizing: '音声を検証して仕上げ中...',
    live_saved_success: '✓ 録画が正常に保存されました！',
    live_saved_desc: '元の音声付きで動画を仕上げました。',
    btn_download_saved: '保存した録画をダウンロード',
    facts_heading: 'Live Video Downloaderの仕組み',
    fact1_title: '元の音声を完全合成',
    fact1_desc: 'YouTubeの高画質動画と音声は別々に配信されますが、Live Video DownloaderはFFmpegで瞬時に結合して音声抜けを防ぎます。',
    fact2_title: 'ブラウザ直接ストリーミング',
    fact2_desc: 'サーバーの順番待ちなしで、リアルタイムにお使いのデバイスへ直接ストリーミングダウンロードします。',
    fact3_title: '生配信とアーカイブ対応',
    fact3_desc: '進行中の生配信をバックグラウンド録画したり、終了したアーカイブをお好みの解像度でダウンロードできます。',
    fact4_title: '清潔・ポップアップなし',
    fact4_desc: '偽のダウンロードボタンやポップアップ、1080pや4Kの有料制限は一切ありません。',
    footer_desc: '公開動画や配信を完全な音声付きでダウンロードできる無料のウェブユーティリティ。',
    footer_disclaimer: 'Live Video Downloaderは独立したツールであり、YouTube、Google、Twitch、Metaとは提携していません。',
    footer_trust_legal: '信頼性と法的情報',
    footer_dmca: 'DMCA / 著作権',
    footer_sitemap: 'サイトマップ (XML)',
    footer_about_help: '会社概要・サポート',
    footer_faq: 'よくある質問',
    footer_health: 'システム稼働状況',
    footer_copyright: '© 2026 Live Video Downloader. All rights reserved.',
    msg_empty_url: '動画リンクを入力または貼り付けてください。',
    msg_invalid_url: '対応していないプラットフォームのリンクです。Live Video DownloaderはYouTube、Instagram、Facebook、X、TikTok、Twitchに対応しています。',
    msg_connecting_live: 'ライブ配信に接続中...'
  },

  ru: {
    nav_downloader: 'Загрузчик',
    nav_about: 'О сервисе',
    nav_contact: 'Контакты',
    nav_privacy: 'Конфиденциальность',
    nav_terms: 'Условия',
    badge_free: '100% Бесплатно • Без всплывающих окон',
    hero_title: 'Скачать видео со звуком',
    hero_subtitle: 'Вставьте ссылку на видео, Short, Reel или трансляцию с YouTube, Instagram, Facebook, X, TikTok или Twitch. До 4K с гарантированным звуком.',
    input_label: 'Ссылка на видео или публикацию',
    input_placeholder: 'https://www.youtube.com/watch?v=... или Instagram, Facebook, X, TikTok, Twitch',
    btn_paste: 'Вставить',
    btn_get_video: 'Получить видео',
    btn_getting_video: 'Подключение...',
    try_example: 'Пример ссылки:',
    choose_format: 'Выберите формат:',
    tab_video: 'Видео (MP4)',
    tab_audio: 'Только аудио (MP3 / M4A)',
    audio_included_headline: '✓ Включает оригинальный звук',
    audio_included_desc: 'Потоки видео и звука объединяются налету, гарантируя полный звук в MP4.',
    audio_silent_headline: '🔇 Нет звука в источнике',
    audio_silent_desc: 'Это видео было опубликовано автором без аудиодорожки.',
    audio_only_headline: '🎵 Извлечение только аудио',
    audio_only_desc: 'Извлекает исходный звук в высоком качестве MP3 (320 кбит/с) или оригинальном AAC.',
    best_available: 'Лучшее качество',
    with_sound: 'Со звуком',
    silent_source: 'Без звука',
    includes_audio: 'Включает звук',
    video_silent: 'Только видео (Без звука)',
    btn_download_mp4: 'Скачать MP4',
    btn_download_mp3: 'Скачать MP3 (320 кбит/с)',
    btn_download_m4a: 'Скачать аудио M4A',
    btn_start_recording: 'Начать запись',
    btn_copy_link: 'Копировать прямую ссылку',
    btn_copied: 'Скопировано в буфер!',
    btn_download_another: '+ Скачать другое',
    trim_heading: 'Обрезать фрагмент (необязательно)',
    trim_start: 'Начало',
    trim_end: 'Конец',
    trim_total: 'Длина фрагмента:',
    preset_full: 'Все видео',
    carousel_label: 'В этой публикации несколько видео. Выберите клип для скачивания:',
    clip_prefix: 'Клип',
    live_badge: '🔴 Сейчас в эфире',
    ready_badge: '● Готово к сохранению',
    live_heading: 'Идет запись трансляции',
    live_desc: 'Трансляция записывается на наших серверах. Вы можете закрыть эту вкладку в любой момент.',
    live_elapsed_label: 'Прошло времени',
    live_size_label: 'Размер записи',
    btn_stop_save: 'Остановить и сохранить',
    live_finalizing: 'Завершение и проверка звука...',
    live_saved_success: '✓ Запись успешно сохранена!',
    live_saved_desc: 'Видео сохранено с синхронизированным оригинальным звуком.',
    btn_download_saved: 'Скачать сохраненную запись',
    facts_heading: 'Как работает Live Video Downloader',
    fact1_title: 'Объединение видео и звука',
    fact1_desc: 'YouTube передает HD-видео и аудио отдельно. Live Video Downloader объединяет их через FFmpeg для идеального звука.',
    fact2_title: 'Прямая загрузка в браузер',
    fact2_desc: 'Файлы загружаются в реальном времени напрямую на ваше устройство без долгих очередей.',
    fact3_title: 'Прямые эфиры и повторы',
    fact3_desc: 'Записывайте прямые трансляции в фоне или скачивайте завершенные записи в любом разрешении.',
    fact4_title: 'Чисто и без всплывающих окон',
    fact4_desc: 'Никаких ложных кнопок, всплывающих окон или платных подписок для 1080p и 4K.',
    footer_desc: 'Бесплатный инструмент для скачивания общедоступных видео и трансляций с чистым звуком.',
    footer_disclaimer: 'Live Video Downloader — независимый сервис, не связанный с YouTube, Google, Twitch или Meta.',
    footer_trust_legal: 'Доверие и правила',
    footer_dmca: 'DMCA / Авторские права',
    footer_sitemap: 'Карта сайта (XML)',
    footer_about_help: 'О сервисе и помощь',
    footer_faq: 'Частые вопросы',
    footer_health: 'Статус серверов',
    footer_copyright: '© 2026 Live Video Downloader. Все права защищены.',
    msg_empty_url: 'Пожалуйста, введите или вставьте ссылку на видео.',
    msg_invalid_url: 'Ссылка на неподдерживаемую платформу. Мы поддерживаем YouTube, Instagram, Facebook, X, TikTok и Twitch.',
    msg_connecting_live: 'Подключение к прямому эфиру...'
  },

  id: {
    nav_downloader: 'Pengunduh',
    nav_about: 'Tentang',
    nav_contact: 'Kontak',
    nav_privacy: 'Privasi',
    nav_terms: 'Ketentuan',
    badge_free: '100% Gratis • Tanpa Pop-up',
    hero_title: 'Unduh video dengan suara',
    hero_subtitle: 'Tempel tautan video, Short, Reel, atau siaran dari YouTube, Instagram, Facebook, X, TikTok, atau Twitch. Simpan hingga 4K dengan audio terjamin.',
    input_label: 'Tautan video atau postingan',
    input_placeholder: 'https://www.youtube.com/watch?v=... atau Instagram, Facebook, X, TikTok, Twitch',
    btn_paste: 'Tempel',
    btn_get_video: 'Dapatkan video',
    btn_getting_video: 'Menghubungkan...',
    try_example: 'Coba contoh:',
    choose_format: 'Pilih format:',
    tab_video: 'Video (MP4)',
    tab_audio: 'Hanya audio (MP3 / M4A)',
    audio_included_headline: '✓ Termasuk Audio Asli',
    audio_included_desc: 'Aliran video dan audio berkualitas tinggi digabungkan secara instan sehingga MP4 Anda memiliki suara penuh.',
    audio_silent_headline: '🔇 Tanpa audio di sumber',
    audio_silent_desc: 'Video sumber ini dipublikasikan tanpa trek audio.',
    audio_only_headline: '🎵 Ekstraksi Audio Saja',
    audio_only_desc: 'Ekstrak audio tersinkronisasi asli sebagai MP3 kualitas tinggi (320 kbps) atau AAC asli.',
    best_available: 'Kualitas Terbaik',
    with_sound: 'Dengan Suara',
    silent_source: 'Sumber Hening',
    includes_audio: 'Termasuk audio',
    video_silent: 'Hanya video (Tanpa suara)',
    btn_download_mp4: 'Unduh MP4',
    btn_download_mp3: 'Unduh MP3 (320 kbps)',
    btn_download_m4a: 'Unduh Audio M4A',
    btn_start_recording: 'Mulai merekam',
    btn_copy_link: 'Salin tautan langsung',
    btn_copied: 'Tersalin ke papan klip!',
    btn_download_another: '+ Unduh lainnya',
    trim_heading: 'Potong segmen waktu tertentu (opsional)',
    trim_start: 'Waktu mulai',
    trim_end: 'Waktu selesai',
    trim_total: 'Total durasi klip:',
    preset_full: 'Video Lengkap',
    carousel_label: 'Postingan ini berisi beberapa video. Pilih klip untuk diunduh:',
    clip_prefix: 'Klip',
    live_badge: '🔴 Sedang live',
    ready_badge: '● Siap disimpan',
    live_heading: 'Perekaman siaran langsung sedang berjalan',
    live_desc: 'Siaran langsung Anda sedang ditangkap di server kami. Anda dapat menutup tab ini dengan aman kapan saja.',
    live_elapsed_label: 'Waktu berlalu',
    live_size_label: 'Ukuran terekam',
    btn_stop_save: 'Berhenti dan simpan',
    live_finalizing: 'Menyelesaikan dan memverifikasi suara...',
    live_saved_success: '✓ Rekaman berhasil disimpan!',
    live_saved_desc: 'Video diselesaikan dengan audio asli yang tersinkronisasi.',
    btn_download_saved: 'Unduh rekaman tersimpan',
    facts_heading: 'Cara kerja Live Video Downloader',
    fact1_title: 'Audio Asli Digabungkan',
    fact1_desc: 'YouTube mengirimkan video HD dan audio secara terpisah. Live Video Downloader menggabungkannya secara otomatis menggunakan FFmpeg.',
    fact2_title: 'Streaming Langsung di Browser',
    fact2_desc: 'Unduhan langsung ditransfer secara real-time ke perangkat Anda tanpa antrean server.',
    fact3_title: 'Siaran Langsung & Tayangan Ulang',
    fact3_desc: 'Rekam siaran langsung di latar belakang atau unduh tayangan ulang yang selesai dalam resolusi pilihan Anda.',
    fact4_title: 'Bersih & Bebas Pop-up',
    fact4_desc: 'Tanpa tombol palsu, pop-up, atau langganan berbayar untuk membuka kualitas 1080p atau 4K.',
    footer_desc: 'Utilitas web gratis dan terbuka untuk mengunduh video dan siaran publik dengan suara tersinkronisasi.',
    footer_disclaimer: 'Live Video Downloader adalah alat independen dan tidak berafiliasi dengan YouTube, Google, Twitch, atau Meta.',
    footer_trust_legal: 'Kepercayaan & Hukum',
    footer_dmca: 'DMCA / Hak Cipta',
    footer_sitemap: 'Peta Situs (XML)',
    footer_about_help: 'Tentang & Bantuan',
    footer_faq: 'Pertanyaan Umum',
    footer_health: 'Status Sistem',
    footer_copyright: '© 2026 Live Video Downloader. Hak cipta dilindungi undang-undang.',
    msg_empty_url: 'Silakan masukkan atau tempel tautan video.',
    msg_invalid_url: 'Tautan dari platform yang tidak didukung. Live Video Downloader mendukung YouTube, Instagram, Facebook, X, TikTok, dan Twitch.',
    msg_connecting_live: 'Menghubungkan ke siaran langsung...'
  }
};

let currentLang = 'en';

/**
 * Returns translated string for a given key, with fallback to English or provided fallback
 */
function t(key, fallback = '') {
  if (translations[currentLang] && translations[currentLang][key]) {
    return translations[currentLang][key];
  }
  if (translations.en && translations.en[key]) {
    return translations.en[key];
  }
  return fallback || key;
}

/**
 * Updates all DOM elements with data-i18n attributes
 */
function applyTranslations() {
  document.documentElement.lang = currentLang;
  
  if (currentLang === 'ar') {
    document.documentElement.setAttribute('dir', 'rtl');
  } else {
    document.documentElement.setAttribute('dir', 'ltr');
  }

  // 1. Text Content
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const trans = t(key);
    if (trans) el.textContent = trans;
  });

  // 1b. Rich HTML Content
  document.querySelectorAll('[data-i18n-html]').forEach(el => {
    const key = el.getAttribute('data-i18n-html');
    const trans = t(key);
    if (trans) el.innerHTML = trans;
  });

  // 2. Placeholders
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder');
    const trans = t(key);
    if (trans) el.setAttribute('placeholder', trans);
  });

  // 3. Titles / Aria labels
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const key = el.getAttribute('data-i18n-title');
    const trans = t(key);
    if (trans) el.setAttribute('title', trans);
  });

  // Sync any language selector dropdowns on the page
  document.querySelectorAll('.lang-select').forEach(select => {
    select.value = currentLang;
  });

  // Dispatch custom events for dynamic components (app.js)
  window.dispatchEvent(new CustomEvent('lvd:langChange', { detail: { lang: currentLang } }));
  window.dispatchEvent(new CustomEvent('streamvault:langChange', { detail: { lang: currentLang } }));
}

/**
 * Changes active language, saves preference, and applies changes
 */
function setLanguage(lang) {
  if (!translations[lang]) lang = 'en';
  currentLang = lang;
  try {
    localStorage.setItem(I18N_STORAGE_KEY, lang);
  } catch (e) {}
  applyTranslations();
}

/**
 * Detects language from localStorage or browser preferences
 */
function detectLanguage() {
  try {
    const saved = localStorage.getItem(I18N_STORAGE_KEY);
    if (saved && translations[saved]) {
      return saved;
    }
  } catch (e) {}

  const browserLang = (navigator.language || navigator.userLanguage || 'en').toLowerCase().split('-')[0];
  if (translations[browserLang]) {
    return browserLang;
  }
  return 'en';
}

// Initialize on DOM load
document.addEventListener('DOMContentLoaded', () => {
  currentLang = detectLanguage();
  applyTranslations();

  // Attach change listener to all language selectors
  document.querySelectorAll('.lang-select').forEach(select => {
    select.value = currentLang;
    select.addEventListener('change', (e) => {
      setLanguage(e.target.value);
    });
  });

  // First-party privacy-safe realtime presence + visit counter (no cookies, no IP/PII stored)
  try {
    const day = new Date().toISOString().slice(0, 10);
    let sid = sessionStorage.getItem('lvd_sid');
    if (!sid) {
      sid = (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
      sessionStorage.setItem('lvd_sid', sid);
    }
    const pagePath = (window.location.pathname || '/').slice(0, 64);
    const sendSignal = (extra) => {
      const payload = JSON.stringify({ sid, path: pagePath, ...extra });
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/analytics/visit', new Blob([payload], { type: 'application/json' }));
      } else {
        fetch('/api/analytics/visit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true
        }).catch(() => {});
      }
    };

    const isNewSession = sessionStorage.getItem('lvd_visit_day') !== day;
    if (isNewSession) sessionStorage.setItem('lvd_visit_day', day);
    sendSignal({ isNewSession });

    let beatCount = 0;
    const heartbeatTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (++beatCount > 40) {
        clearInterval(heartbeatTimer);
        return;
      }
      sendSignal({ heartbeat: true });
    }, 45000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && beatCount <= 40) {
        sendSignal({ heartbeat: true });
      }
    });
    window.addEventListener('pagehide', () => {
      clearInterval(heartbeatTimer);
      sendSignal({ leaving: true });
    });
  } catch {}
});

// Expose globally
window.StreamVaultI18n = window.LiveVideoDownloaderI18n = {
  t,
  setLanguage,
  getLanguage: () => currentLang,
  addTranslations: (moreTranslations) => {
    for (const lang in moreTranslations) {
      if (!translations[lang]) translations[lang] = {};
      Object.assign(translations[lang], moreTranslations[lang]);
    }
    applyTranslations();
  },
  applyTranslations,
  translations
};
