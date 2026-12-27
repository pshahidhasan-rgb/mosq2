/**
 * Curated Authentic Islamic Books, Ordered Learning Tracks, Fiqh, Seerah,
 * 40 Hadith of Imam An-Nawawi, Riyad as-Salihin, Hisn al-Muslim, 99 Names of Allah,
 * Mood Du'as, Tazkiyah, and Explore Islam Guides (for Non-Muslims & New Seekers).
 *
 * Strictly zero website branding. Every Quran/Hadith entry carries its authentic source citation.
 */

'use strict';

const NAWAWI_40 = [
  { n: 1, title: 'Actions Are by Intentions', ref: 'Sahih al-Bukhari #1 • Sahih Muslim #1907', grade: 'Agreed Upon', ar: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى', en: 'Verily actions are judged only by intentions, and every person shall have only that which they intended.' },
  { n: 2, title: 'Islam, Iman, and Ihsan (Hadith of Jibril)', ref: 'Sahih Muslim #8', grade: 'Sahih', ar: 'الإِسْلامُ أَنْ تَشْهَدَ أَنْ لا إِلَهَ إِلا اللهُ وَأَنَّ مُحَمَّدًا رَسُولُ اللهِ وَتُقِيمَ الصَّلاةَ وَتُؤْتِيَ الزَّكَاةَ وَتَصُومَ رَمَضَانَ وَتَحُجَّ الْبَيْتَ إِنِ اسْتَطَعْتَ إِلَيْهِ سَبِيلاً', en: 'Islam is to testify that none has the right to be worshipped except Allah and Muhammad is His Messenger, to establish prayer, give Zakat, fast Ramadan, and make Hajj if able. Iman is to believe in Allah, His angels, His books, His messengers, the Last Day, and Qadr. Ihsan is to worship Allah as if you see Him.' },
  { n: 3, title: 'The Five Pillars of Islam', ref: 'Sahih al-Bukhari #8 • Sahih Muslim #16', grade: 'Agreed Upon', ar: 'بُنِيَ الإِسْلامُ عَلَى خَمْسٍ: شَهَادَةِ أَنْ لا إِلَهَ إِلا اللهُ وَأَنَّ مُحَمَّدًا رَسُولُ اللهِ، وَإِقَامِ الصَّلاةِ، وَإِيتَاءِ الزَّكَاةِ، وَحَجِّ الْبَيْتِ، وَصَوْمِ رَمَضَانَ', en: 'Islam is built upon five pillars: testifying that there is no deity worthy of worship except Allah and Muhammad is His Messenger, establishing prayer, paying Zakat, making pilgrimage to the House, and fasting Ramadan.' },
  { n: 4, title: 'Stages of Creation and Divine Decree', ref: 'Sahih al-Bukhari #3208 • Sahih Muslim #2643', grade: 'Agreed Upon', ar: 'إِنَّ أَحَدَكُمْ يُجْمَعُ خَلْقُهُ فِي بَطْنِ أُمِّهِ أَرْبَعِينَ يَوْمًا', en: 'Each of you is brought together in his mother’s womb for forty days, then becomes a clinging clot, then a lump of flesh; then an angel is sent to breathe the soul into him and write four things: his provision, lifespan, deeds, and whether he will be blessed or wretched.' },
  { n: 5, title: 'Rejecting Unfounded Innovations', ref: 'Sahih al-Bukhari #2697 • Sahih Muslim #1718', grade: 'Agreed Upon', ar: 'مَنْ أَحْدَثَ فِي أَمْرِنَا هَذَا مَا لَيْسَ مِنْهُ فَهُوَ رَدٌّ', en: 'Whoever innovates something into this matter of ours (Islam) that is not a part of it will have it rejected.' },
  { n: 6, title: 'The Lawful and the Unlawful Are Clear', ref: 'Sahih al-Bukhari #52 • Sahih Muslim #1599', grade: 'Agreed Upon', ar: 'إِنَّ الْحَلالَ بَيِّنٌ وَإِنَّ الْحَرَامَ بَيِّنٌ، وَبَيْنَهُمَا أُمُورٌ مُشْتَبِهَاتٌ... أَلا وَإِنَّ فِي الْجَسَدِ مُضْغَةً إِذَا صَلَحَتْ صَلَحَ الْجَسَدُ كُلُّهُ وَإِذَا فَسَدَتْ فَسَدَ الْجَسَدُ كُلُّهُ أَلا وَهِيَ الْقَلْبُ', en: 'Both the lawful and the unlawful are clear, and between them are doubtful matters. Truly in the body there is a morsel of flesh; if it is sound, the whole body is sound, and if it is corrupt, the whole body is corrupt — indeed, it is the heart.' },
  { n: 7, title: 'Religion Is Sincere Advice (Nasihah)', ref: 'Sahih Muslim #55', grade: 'Sahih', ar: 'الدِّينُ النَّصِيحَةُ، قُلْنَا: لِمَنْ؟ قَالَ: للهِ وَلِكِتَابِهِ وَلِرَسُولِهِ وَلأَئِمَّةِ الْمُسْلِمِينَ وَعَامَّتِهِمْ', en: 'The religion is sincere advice. We asked: To whom? He said: To Allah, His Book, His Messenger, the leaders of the Muslims, and the common folk.' },
  { n: 8, title: 'Sanctity of Life and Property', ref: 'Sahih al-Bukhari #25 • Sahih Muslim #22', grade: 'Agreed Upon', ar: 'فَإِذَا فَعَلُوا ذَلِكَ عَصَمُوا مِنِّي دِمَاءَهُمْ وَأَمْوَالَهُمْ إِلا بِحَقِّ الإِسْلامِ وَحِسَابُهُمْ عَلَى اللهِ', en: 'Once people testify to Tawhid, establish prayer, and pay Zakat, their blood and property are protected except by right of law, and their reckoning is with Allah.' },
  { n: 9, title: 'Avoiding What Is Forbidden & Doing What You Can', ref: 'Sahih al-Bukhari #7288 • Sahih Muslim #1337', grade: 'Agreed Upon', ar: 'مَا نَهَيْتُكُمْ عَنْهُ فَاجْتَنِبُوهُ، وَمَا أَمَرْتُكُمْ بِهِ فَأْتُوا مِنْهُ مَا اسْتَطَعْتُمْ', en: 'What I have forbidden you, avoid. What I have commanded you, do as much of it as you are able. Those before you perished only through excessive questioning and differing with their prophets.' },
  { n: 10, title: 'Allah Is Pure and Accepts Only the Pure', ref: 'Sahih Muslim #1015', grade: 'Sahih', ar: 'إِنَّ اللهَ طَيِّبٌ لا يَقْبَلُ إِلا طَيِّبًا', en: 'Truly Allah is Pure and accepts only what is pure. Allah has commanded the believers to consume only from the pure and lawful provision before calling upon Him.' },
  { n: 11, title: 'Leave What Makes You Doubt', ref: 'Jami at-Tirmidhi #2518 • Sunan an-Nasai #5711', grade: 'Sahih', ar: 'دَعْ مَا يَرِيبُكَ إِلَى مَا لا يَرِيبُكَ', en: 'Leave that which makes you doubt for that which does not make you doubt.' },
  { n: 12, title: 'Leaving What Does Not Concern You', ref: 'Jami at-Tirmidhi #2317 • Sunan Ibn Majah #3976', grade: 'Hasan', ar: 'مِنْ حُسْنِ إِسْلامِ الْمَرْءِ تَرْكُهُ مَا لا يَعْنِيهِ', en: 'Part of the perfection of a person’s Islam is leaving alone that which does not concern them.' },
  { n: 13, title: 'Love for Your Brother What You Love for Yourself', ref: 'Sahih al-Bukhari #13 • Sahih Muslim #45', grade: 'Agreed Upon', ar: 'لا يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ', en: 'None of you truly believes until he loves for his brother what he loves for himself.' },
  { n: 14, title: 'Sanctity of a Muslim’s Life', ref: 'Sahih al-Bukhari #6878 • Sahih Muslim #1676', grade: 'Agreed Upon', ar: 'لا يَحِلُّ دَمُ امْرِئٍ مُسْلِمٍ يَشْهَدُ أَنْ لا إِلَهَ إِلا اللهُ وَأَنِّي رَسُولُ اللهِ إِلا بِإِحْدَى ثَلاثٍ', en: 'The blood of a Muslim who testifies that there is no deity worthy of worship except Allah and that I am His Messenger is strictly inviolable except under strict judicial verdicts.' },
  { n: 15, title: 'Good Speech, Neighbors, and Guests', ref: 'Sahih al-Bukhari #6018 • Sahih Muslim #47', grade: 'Agreed Upon', ar: 'مَنْ كَانَ يُؤْمِنُ بِاللهِ وَالْيَوْمِ الآخِرِ فَلْيَقُلْ خَيْرًا أَوْ لِيَصْمُتْ', en: 'Whoever believes in Allah and the Last Day should speak good or remain silent. Whoever believes in Allah and the Last Day should honor his neighbor, and should honor his guest.' },
  { n: 16, title: 'Do Not Get Angry', ref: 'Sahih al-Bukhari #6116', grade: 'Sahih', ar: 'لا تَغْضَبْ، فَرَدَّدَ مِرَارًا قَالَ: لا تَغْضَبْ', en: 'A man asked the Prophet ﷺ for advice. He said: “Do not get angry.” The man repeated his request several times, and each time he replied: “Do not get angry.”' },
  { n: 17, title: 'Excellence (Ihsan) in All Matters', ref: 'Sahih Muslim #1955', grade: 'Sahih', ar: 'إِنَّ اللهَ كَتَبَ الإِحْسَانَ عَلَى كُلِّ شَيْءٍ', en: 'Verily Allah has prescribed excellence (Ihsan) in all things, including mercy and kindness even toward animals.' },
  { n: 18, title: 'Taqwa, Good Deeds, and Noble Character', ref: 'Jami at-Tirmidhi #1987', grade: 'Hasan', ar: 'اتَّقِ اللهَ حَيْثُمَا كُنْتَ، وَأَتْبِعِ السَّيِّئَةَ الْحَسَنَةَ تَمْحُهَا، وَخَالِقِ النَّاسَ بِخُلُقٍ حَسَنٍ', en: 'Have Taqwa (mindfulness) of Allah wherever you are, follow a bad deed with a good deed to wipe it out, and treat people with good character.' },
  { n: 19, title: 'Guard Allah and He Will Guard You', ref: 'Jami at-Tirmidhi #2516', grade: 'Sahih', ar: 'احْفَظِ اللهَ يَحْفَظْكَ، احْفَظِ اللهَ تَجِدْهُ تُجَاهَكَ، إِذَا سَأَلْتَ فَاسْأَلِ اللهَ، وَإِذَا اسْتَعَنْتَ فَاسْتَعِنْ بِاللهِ', en: 'Be mindful of Allah, and He will protect you. Be mindful of Allah, and you will find Him before you. When you ask, ask Allah; when you seek help, seek help from Allah. Know that victory comes with patience, relief with distress, and ease with hardship.' },
  { n: 20, title: 'Modesty (Haya) Is From Prophethood', ref: 'Sahih al-Bukhari #3484', grade: 'Sahih', ar: 'إِذَا لَمْ تَسْتَحِ فَاصْنَعْ مَا شِئْتَ', en: 'One of the teachings preserved from the earliest prophets is: If you feel no modesty (shyness before Allah), then you will do whatever you wish.' },
  { n: 21, title: 'Say “I Believe in Allah,” Then Stay Steadfast', ref: 'Sahih Muslim #38', grade: 'Sahih', ar: 'قُلْ: آمَنْتُ بِاللهِ، ثُمَّ اسْتَقِمْ', en: 'A companion asked for one word covering Islam so he would never need to ask anyone else. The Prophet ﷺ said: “Say: I believe in Allah, then remain steadfast.”' },
  { n: 22, title: 'Entering Paradise Through the Essentials', ref: 'Sahih Muslim #15', grade: 'Sahih', ar: 'أَرَأَيْتَ إِذَا صَلَّيْتُ الصَّلَوَاتِ الْمَكْتُوبَاتِ، وَصُمْتُ رَمَضَانَ، وَأَحْلَلْتُ الْحَلالَ، وَحَرَّمْتُ الْحَرَامَ', en: 'A man asked: If I perform the obligatory prayers, fast Ramadan, treat the halal as lawful and the haram as forbidden, and add nothing more — will I enter Paradise? The Prophet ﷺ replied: “Yes.”' },
  { n: 23, title: 'Purity Is Half of Faith', ref: 'Sahih Muslim #223', grade: 'Sahih', ar: 'الطُّهُورُ شَطْرُ الإِيمَانِ، وَالْحَمْدُ للهِ تَمْلأُ الْمِيزَانَ... وَالصَّلاةُ نُورٌ، وَالصَّدَقَةُ بُرْهَانٌ، وَالصَّبْرُ ضِيَاءٌ، وَالْقُرْآنُ حُجَّةٌ لَكَ أَوْ عَلَيْكَ', en: 'Purity is half of faith. Alhamdulillah fills the scales. Prayer is light, charity is proof, patience is illumination, and the Qur’an is a witness for you or against you.' },
  { n: 24, title: 'Allah Has Forbidden Oppression', ref: 'Sahih Muslim #2577', grade: 'Sahih (Hadith Qudsi)', ar: 'يَا عِبَادِي إِنِّي حَرَّمْتُ الظُّلْمَ عَلَى نَفْسِي وَجَعَلْتُهُ بَيْنَكُمْ مُحَرَّمًا فَلا تَظَالَمُوا', en: 'O My servants, I have forbidden oppression for Myself and made it forbidden among you, so do not oppress one another. All of you are astray except whom I guide, so seek guidance from Me and I shall guide you.' },
  { n: 25, title: 'Charity Beyond Wealth', ref: 'Sahih Muslim #1006', grade: 'Sahih', ar: 'أَوَلَيْسَ قَدْ جَعَلَ اللهُ لَكُمْ مَا تَصَّدَّقُونَ؟ إِنَّ بِكُلِّ تَسْبِيحَةٍ صَدَقَةً، وَكُلِّ تَكْبِيرَةٍ صَدَقَةً', en: 'Every SubhanAllah is charity, every Allahu Akbar is charity, every Alhamdulillah is charity, every La ilaha illallah is charity, enjoining good is charity, forbidding evil is charity.' },
  { n: 26, title: 'Every Joint Owes Daily Charity', ref: 'Sahih al-Bukhari #2989 • Sahih Muslim #1009', grade: 'Agreed Upon', ar: 'كُلُّ سُلامَى مِنَ النَّاسِ عَلَيْهِ صَدَقَةٌ كُلَّ يَوْمٍ تَطْلُعُ فِيهِ الشَّمْسُ', en: 'Making peace between two people is charity, helping someone mount their ride or lift their luggage is charity, a good word is charity, every step to prayer is charity, and removing harm from the path is charity.' },
  { n: 27, title: 'Righteousness Is Good Character', ref: 'Sahih Muslim #2553', grade: 'Sahih', ar: 'الْبِرُّ حُسْنُ الْخُلُقِ، وَالإِثْمُ مَا حَاكَ فِي صَدْرِكَ وَكَرِهْتَ أَنْ يَطَّلِعَ عَلَيْهِ النَّاسُ', en: 'Righteousness is good character, and sin is that which wavers in your heart and which you would dislike people to find out about.' },
  { n: 28, title: 'Holding Fast to the Sunnah', ref: 'Jami at-Tirmidhi #2676 • Sunan Abi Dawud #4607', grade: 'Sahih', ar: 'أُوصِيكُمْ بِتَقْوَى اللهِ عَزَّ وَجَلَّ، وَالسَّمْعِ وَالطَّاعَةِ... فَعَلَيْكُمْ بِسُنَّتِي وَسُنَّةِ الْخُلَفَاءِ الرَّاشِدِينَ الْمَهْدِيِّينَ', en: 'I advise you to fear Allah and to hear and obey; hold fast to my Sunnah and the Sunnah of the rightly guided Caliphs after me.' },
  { n: 29, title: 'Doors of Goodness', ref: 'Jami at-Tirmidhi #2616', grade: 'Sahih', ar: 'أَلا أَدُلُّكَ عَلَى أَبْوَابِ الْخَيْرِ؟ الصَّوْمُ جُنَّةٌ، وَالصَّدَقَةُ تُطْفِئُ الْخَطِيئَةَ كَمَا يُطْفِئُ الْمَاءُ النَّارَ', en: 'Shall I guide you to the doors of goodness? Fasting is a shield, charity extinguishes sin just as water extinguishes fire, and praying in the depths of night. And the restraint of the tongue safeguards all of it.' },
  { n: 30, title: 'Sacred Limits & Mercy in Silence', ref: 'Ad-Daraqutni • Hasan', grade: 'Hasan', ar: 'إِنَّ اللهَ تَعَالَى فَرَضَ فَرَائِضَ فَلا تُضَيِّعُوهَا، وَحَدَّ حُدُودًا فَلا تَعْتَدُوهَا', en: 'Allah has laid down obligations, so do not neglect them; set boundaries, so do not overstep them; forbidden things, so do not violate them; and remained silent on matters out of mercy, not forgetfulness — so do not probe excessively.' },
  { n: 31, title: 'Detachment From Worldly Attachment (Zuhd)', ref: 'Sunan Ibn Majah #4102', grade: 'Hasan', ar: 'ازْهَدْ فِي الدُّنْيَا يُحِبَّكَ اللهُ، وَازْهَدْ فِيمَا عِنْدَ النَّاسِ يُحِبَّكَ النَّاسُ', en: 'Be detached from worldly obsession and Allah will love you; be detached from what is in people’s hands and people will love you.' },
  { n: 32, title: 'Do Not Cause Harm or Reciprocate Harm', ref: 'Sunan Ibn Majah #2340', grade: 'Sahih', ar: 'لا ضَرَرَ وَلا ضِرَارَ', en: 'There should be neither harming nor reciprocating harm.' },
  { n: 33, title: 'Proof Rests on the Claimant', ref: 'Al-Bayhaqi • Sahih al-Bukhari (part)', grade: 'Hasan', ar: 'الْبَيِّنَةُ عَلَى الْمُدَّعِي وَالْيَمِينُ عَلَى مَنْ أَنْكَرَ', en: 'Clear proof rests upon the one making a claim, and a solemn oath upon the one who denies it.' },
  { n: 34, title: 'Changing Wrong With Wisdom', ref: 'Sahih Muslim #49', grade: 'Sahih', ar: 'مَنْ رَأَى مِنْكُمْ مُنْكَرًا فَلْيُغَيِّرْهُ بِيَدِهِ، فَإِنْ لَمْ يَسْتَطِعْ فَبِلِسَانِهِ، فَإِنْ لَمْ يَسْتَطِعْ فَبِقَلْبِهِ وَذَلِكَ أَضْعَفُ الإِيمَانِ', en: 'Whoever among you sees an evil, let him correct it with his hand (if authorized); if he cannot, then with his tongue; and if he cannot, then in his heart — and that is the weakest level of faith.' },
  { n: 35, title: 'Islamic Brotherhood', ref: 'Sahih Muslim #2564', grade: 'Sahih', ar: 'لا تَحَاسَدُوا، وَلا تَنَاجَشُوا، وَلا تَبَاغَضُوا، وَلا تَدَابَرُوا... وَكُونُوا عِبَادَ اللهِ إِخْوَانًا', en: 'Do not envy one another, do not deceive one another in trade, do not hate one another, do not turn away from one another, and be, O servants of Allah, brothers. A Muslim is the brother of a Muslim: he does not oppress, forsake, or belittle him.' },
  { n: 36, title: 'Relieving a Believer’s Hardship', ref: 'Sahih Muslim #2699', grade: 'Sahih', ar: 'مَنْ نَفَّسَ عَنْ مُؤْمِنٍ كُرْبَةً مِنْ كُرَبِ الدُّنْيَا نَفَّسَ اللهُ عَنْهُ كُرْبَةً مِنْ كُرَبِ يَوْمِ الْقِيَامَةِ', en: 'Whoever relieves a believer of a hardship in this world, Allah will relieve him of a hardship on the Day of Resurrection. Allah continues to help His servant so long as the servant helps his brother. Whoever walks a path seeking knowledge, Allah makes easy a path to Paradise.' },
  { n: 37, title: 'Allah’s Mercy in Multiplying Good Deeds', ref: 'Sahih al-Bukhari #6491 • Sahih Muslim #131', grade: 'Agreed Upon', ar: 'إِنَّ اللهَ كَتَبَ الْحَسَنَاتِ وَالسَّيِّئَاتِ... فَمَنْ هَمَّ بِحَسَنَةٍ فَلَمْ يَعْمَلْهَا كَتَبَهَا اللهُ عِنْدَهُ حَسَنَةً كَامِلَةً', en: 'Whoever intends a good deed and does not do it, Allah records it as a full good deed; if he does it, Allah records ten to seven hundred times as much. Whoever intends a bad deed and leaves it for Allah’s sake, Allah records it as a full good deed.' },
  { n: 38, title: 'Attaining the Love of Allah (Hadith Qudsi)', ref: 'Sahih al-Bukhari #6502', grade: 'Sahih (Hadith Qudsi)', ar: 'وَمَا تَقَرَّبَ إِلَيَّ عَبْدِي بِشَيْءٍ أَحَبَّ إِلَيَّ مِمَّا افْتَرَضْتُ عَلَيْهِ، وَمَا يَزَالُ عَبْدِي يَتَقَرَّبُ إِلَيَّ بِالنَّوَافِلِ حَتَّى أُحِبَّهُ', en: 'Nothing brings My servant nearer to Me more beloved than what I have obligated upon him; and My servant continues drawing nearer through voluntary acts of worship until I love him.' },
  { n: 39, title: 'Forgiveness for Mistakes & Forgetfulness', ref: 'Sunan Ibn Majah #2045', grade: 'Hasan', ar: 'إِنَّ اللهَ تَجَاوَزَ لِي عَنْ أُمَّتِي الْخَطَأَ وَالنِّسْيَانَ وَمَا اسْتُكْرِهُوا عَلَيْهِ', en: 'Allah has pardoned my Ummah for honest mistakes, forgetfulness, and what they are forced to do under coercion.' },
  { n: 40, title: 'Live in This World as a Traveler', ref: 'Sahih al-Bukhari #6416', grade: 'Sahih', ar: 'كُنْ فِي الدُّنْيَا كَأَنَّكَ غَرِيبٌ أَوْ عَابِرُ سَبِيلٍ', en: 'Be in this world as though you were a stranger or a traveler passing through. When evening comes, do not expect to see the morning; when morning comes, do not expect to see the evening.' },
  { n: 41, title: 'Aligning Desires With Guidance', ref: 'Al-Arbain an-Nawawiyyah #41', grade: 'Scholarly Classic', ar: 'لا يُؤْمِنُ أَحَدُكُمْ حَتَّى يَكُونَ هَوَاهُ تَبَعًا لِمَا جِئْتُ بِهِ', en: 'None of you reaches full perfection of faith until his desires follow what I have brought of guidance.' },
  { n: 42, title: 'The Vastness of Allah’s Forgiveness (Hadith Qudsi)', ref: 'Jami at-Tirmidhi #3540', grade: 'Hasan Sahih', ar: 'يَا ابْنَ آدَمَ إِنَّكَ مَا دَعَوْتَنِي وَرَجَوْتَنِي غَفَرْتُ لَكَ عَلَى مَا كَانَ فِيكَ وَلا أُبَالِي', en: 'O son of Adam, so long as you call upon Me and hope in Me, I shall forgive you for whatever you have done and I do not mind. Even if your sins reached the clouds of the sky, then you asked My forgiveness, I would forgive you.' }
];

const RIYAD_AS_SALIHIN = [
  { n: 1, title: 'Chapter: Sincerity (Ikhlas)', ref: 'Sahih Muslim #2964', grade: 'Sahih', ar: 'إِنَّ اللهَ لا يَنْظُرُ إِلَى صُوَرِكُمْ وَأَمْوَالِكُمْ، وَلَكِنْ يَنْظُرُ إِلَى قُلُوبِكُمْ وَأَعْمَالِكُمْ', en: 'Allah does not look at your outward appearance or your wealth, but He looks at your hearts and your deeds.' },
  { n: 2, title: 'Chapter: Repentance (Tawbah)', ref: 'Sahih Muslim #2702', grade: 'Sahih', ar: 'يَا أَيُّهَا النَّاسُ تُوبُوا إِلَى اللهِ وَاسْتَغْفِرُوهُ، فَإِنِّي أَتُوبُ فِي الْيَوْمِ مِائَةَ مَرَّةٍ', en: 'O people, turn to Allah in repentance and seek His forgiveness, for I repent to Him a hundred times every day.' },
  { n: 3, title: 'Chapter: Patience (Sabr)', ref: 'Sahih Muslim #2999', grade: 'Sahih', ar: 'عَجَبًا لأَمْرِ الْمُؤْمِنِ إِنَّ أَمْرَهُ كُلَّهُ خَيْرٌ', en: 'Wondrous is the affair of the believer, for all of his affair is good: if ease befalls him he is grateful, and that is good for him; if hardship befalls him he is patient, and that is good for him.' },
  { n: 4, title: 'Chapter: Truthfulness (Sidq)', ref: 'Sahih al-Bukhari #6094 • Sahih Muslim #2607', grade: 'Agreed Upon', ar: 'عَلَيْكُمْ بِالصِّدْقِ، فَإِنَّ الصِّدْقَ يَهْدِي إِلَى الْبِرِّ، وَإِنَّ الْبِرَّ يَهْدِي إِلَى الْجَنَّةِ', en: 'Hold fast to truthfulness, for truthfulness leads to righteousness, and righteousness leads to Paradise.' },
  { n: 5, title: 'Chapter: Kindness to Parents', ref: 'Sahih al-Bukhari #5971 • Sahih Muslim #2548', grade: 'Agreed Upon', ar: 'أُمُّكَ، ثُمَّ أُمُّكَ، ثُمَّ أُمُّكَ، ثُمَّ أَبُوكَ', en: 'A man asked: Who is most deserving of my good companionship? The Prophet ﷺ said: “Your mother.” He asked: Then who? “Your mother.” Then who? “Your mother.” Then who? “Your father.”' },
  { n: 6, title: 'Chapter: Gentle Mercy & Kindness', ref: 'Sahih Muslim #2594', grade: 'Sahih', ar: 'إِنَّ الرِّفْقَ لا يَكُونُ فِي شَيْءٍ إِلا زَانَهُ، وَلا يُنْزَعُ مِنْ شَيْءٍ إِلا شَانَهُ', en: 'Kindness (gentleness) is not found in anything except that it beautifies it, and it is not removed from anything except that it makes it defective.' },
  { n: 7, title: 'Chapter: Controlling Anger (True Strength)', ref: 'Sahih al-Bukhari #6114 • Sahih Muslim #2609', grade: 'Agreed Upon', ar: 'لَيْسَ الشَّدِيدُ بِالصُّرَعَةِ، إِنَّمَا الشَّدِيدُ الَّذِي يَمْلِكُ نَفْسَهُ عِنْدَ الْغَضَبِ', en: 'The truly strong person is not the one who wrestles others down; the truly strong person is the one who controls himself in a moment of anger.' },
  { n: 8, title: 'Chapter: Remembering Allah (Dhikr)', ref: 'Sahih al-Bukhari #6406 • Sahih Muslim #2694', grade: 'Agreed Upon', ar: 'كَلِمَتَانِ خَفِيفَتَانِ عَلَى اللِّسَانِ، ثَقِيلَتَانِ فِي الْمِيزَانِ، حَبِيبَتَانِ إِلَى الرَّحْمَنِ: سُبْحَانَ اللهِ وَبِحَمْدِهِ، سُبْحَانَ اللهِ الْعَظِيمِ', en: 'Two words are light on the tongue, heavy on the scales, and beloved to the Most Merciful: SubhanAllahi wa bihamdihi, SubhanAllahil-Azim.' },
  { n: 9, title: 'Chapter: Visiting the Sick', ref: 'Jami at-Tirmidhi #969', grade: 'Sahih', ar: 'مَا مِنْ مُسْلِمٍ يَعُودُ مُسْلِمًا غُدْوَةً إِلا صَلَّى عَلَيْهِ سَبْعُونَ أَلْفَ مَلَكٍ حَتَّى يُمْسِيَ', en: 'No Muslim visits a sick brother in the morning except that seventy thousand angels send blessings upon him until evening.' },
  { n: 10, title: 'Chapter: Greeting With Peace (Salam)', ref: 'Sahih Muslim #54', grade: 'Sahih', ar: 'أَوَلا أَدُلُّكُمْ عَلَى شَيْءٍ إِذَا فَعَلْتُمُوهُ تَحَابَبْتُمْ؟ أَفْشُوا السَّلامَ بَيْنَكُمْ', en: 'Shall I tell you of something which, if you do it, will make you love one another? Spread peace (Salam) among yourselves.' },
  { n: 11, title: 'Chapter: Seeking Knowledge', ref: 'Sahih Muslim #2699', grade: 'Sahih', ar: 'مَنْ سَلَكَ طَرِيقًا يَلْتَمِسُ فِيهِ عِلْمًا سَهَّلَ اللهُ لَهُ بِهِ طَرِيقًا إِلَى الْجَنَّةِ', en: 'Whoever travels a path in search of beneficial knowledge, Allah will make easy for him a path to Paradise.' },
  { n: 12, title: 'Chapter: Contentment & Real Wealth', ref: 'Sahih al-Bukhari #6446 • Sahih Muslim #1051', grade: 'Agreed Upon', ar: 'لَيْسَ الْغِنَى عَنْ كَثْرَةِ الْعَرَضِ، وَلَكِنَّ الْغِنَى غِنَى النَّفْسِ', en: 'True richness is not an abundance of worldly possessions; rather, true richness is richness of the soul.' }
];

const HISN_AL_MUSLIM = [
  { n: 1, title: 'Upon Waking Up', ref: 'Sahih al-Bukhari #6312', grade: 'Sahih', ar: 'الْحَمْدُ للهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ', en: 'Alhamdu lillahil-ladhi ahyana ba’da ma amatana wa ilayhin-nushur. — All praise is for Allah who gave us life after causing us to die, and to Him is the resurrection.' },
  { n: 2, title: 'Morning & Evening Protection', ref: 'Sunan Abi Dawud #5074', grade: 'Sahih', ar: 'اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ', en: 'Allahumma bika asbahna, wa bika amsayna, wa bika nahya, wa bika namutu, wa ilaykan-nushur. — O Allah, by You we enter the morning and evening, by You we live and die, and to You is the return.' },
  { n: 3, title: 'Sayyid al-Istighfar (Master Supplication for Forgiveness)', ref: 'Sahih al-Bukhari #6306', grade: 'Sahih', ar: 'اللَّهُمَّ أَنْتَ رَبِّي لا إِلَهَ إِلا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لا يَغْفِرُ الذُّنُوبَ إِلا أَنْتَ', en: 'O Allah, You are my Lord, none has the right to be worshipped except You. You created me and I am Your servant, faithful to Your covenant as best I can. I seek refuge from the evil I have done, acknowledge Your blessings and my sins — forgive me, for none forgives sins except You.' },
  { n: 4, title: 'Entering the Mosque', ref: 'Sahih Muslim #713', grade: 'Sahih', ar: 'اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ', en: 'Allahummaf-tah li abwaba rahmatik. — O Allah, open for me the doors of Your mercy.' },
  { n: 5, title: 'Leaving the Mosque', ref: 'Sahih Muslim #713', grade: 'Sahih', ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ', en: 'Allahumma inni as’aluka min fadlik. — O Allah, I ask You from Your bounty.' },
  { n: 6, title: 'After Completing Obligatory Prayer', ref: 'Sahih Muslim #591', grade: 'Sahih', ar: 'أَسْتَغْفِرُ اللهَ (ثَلاثًا) اللَّهُمَّ أَنْتَ السَّلامُ وَمِنْكَ السَّلامُ، تَبَارَكْتَ يَا ذَا الْجَلالِ وَالإِكْرَامِ', en: 'Astaghfirullah (3x). Allahumma Antas-Salam wa minkas-salam, tabarakta ya Dhal-Jalali wal-Ikram. — I seek Allah’s forgiveness. O Allah, You are Peace and from You comes peace; blessed are You, Possessor of Majesty and Honor.' },
  { n: 7, title: 'Before Leaving Home', ref: 'Sunan Abi Dawud #5095 • Jami at-Tirmidhi #3426', grade: 'Sahih', ar: 'بِسْمِ اللهِ، تَوَكَّلْتُ عَلَى اللهِ، وَلا حَوْلَ وَلا قُوَّةَ إِلا بِاللهِ', en: 'Bismillah, tawakkaltu ‘alallah, wa la hawla wa la quwwata illa billah. — In the name of Allah, I place my trust in Allah; there is no power or strength except through Allah.' },
  { n: 8, title: 'Before Sleeping', ref: 'Sahih al-Bukhari #6324', grade: 'Sahih', ar: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا', en: 'Bismika Allahumma amutu wa ahya. — In Your name, O Allah, I die (sleep) and I live (wake).' },
  { n: 9, title: 'Traveling (Supplication of the Journey)', ref: 'Sahih Muslim #1342', grade: 'Sahih', ar: 'سُبْحَانَ الَّذِي سَخَّرَ لَنَا هَذَا وَمَا كُنَّا لَهُ مُقْرِنِينَ، وَإِنَّا إِلَى رَبِّنَا لَمُنْقَلِبُونَ', en: 'Subhanal-ladhi sakh-khara lana hadha wa ma kunna lahu muqrinin, wa inna ila Rabbina lamunqalibun. — Glory to Him who placed this transport at our service, and to our Lord we shall surely return.' },
  { n: 10, title: 'Du’a for Beneficial Knowledge & Pure Provision', ref: 'Sunan Ibn Majah #925', grade: 'Sahih', ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلاً مُتَقَبَّلاً', en: 'Allahumma inni as’aluka ‘ilman nafi’an, wa rizqan tayyiban, wa ‘amalan mutaqabbalan. — O Allah, I ask You for beneficial knowledge, pure provision, and deeds that are accepted.' }
];

const ASMA_UL_HUSNA = [
  [1,'الرَّحْمَنُ','Ar-Rahman','The Most Compassionate'],[2,'الرَّحِيمُ','Ar-Rahim','The Most Merciful'],[3,'الْمَلِكُ','Al-Malik','The Sovereign King'],
  [4,'الْقُدُّوسُ','Al-Quddus','The Absolutely Pure'],[5,'السَّلاَمُ','As-Salam','The Source of Peace'],[6,'الْمُؤْمِنُ','Al-Mu’min','The Giver of Faith & Security'],
  [7,'الْمُهَيْمِنُ','Al-Muhaymin','The Ever-Watchful Guardian'],[8,'الْعَزِيزُ','Al-Aziz','The Almighty'],[9,'الْجَبَّارُ','Al-Jabbar','The Restorer & Compeller'],
  [10,'الْمُتَكَبِّرُ','Al-Mutakabbir','The Supreme in Majesty'],[11,'الْخَالِقُ','Al-Khaliq','The Creator'],[12,'الْبَارِئُ','Al-Bari’','The Maker of Order'],
  [13,'الْمُصَوِّرُ','Al-Musawwir','The Fashioner'],[14,'الْغَفَّارُ','Al-Ghaffar','The All-Forgiving'],[15,'الْقَهَّارُ','Al-Qahhar','The Subduer'],
  [16,'الْوَهَّابُ','Al-Wahhab','The Ever-Giving Bestower'],[17,'الرَّزَّاقُ','Ar-Razzaq','The Constant Provider'],[18,'الْفَتَّاحُ','Al-Fattah','The Opener'],
  [19,'اَلْعَلِيْمُ','Al-Alim','The All-Knowing'],[20,'الْقَابِضُ','Al-Qabid','The Withholder'],[21,'الْبَاسِطُ','Al-Basit','The Expander'],
  [22,'الْخَافِضُ','Al-Khafid','The Abaser'],[23,'الرَّافِعُ','Ar-Rafi’','The Exalter'],[24,'الْمُعِزُّ','Al-Mu’izz','The Bestower of Honor'],
  [25,'المُذِلُّ','Al-Mudhill','The Humiliator'],[26,'السَّمِيعُ','As-Sami’','The All-Hearing'],[27,'الْبَصِيرُ','Al-Basir','The All-Seeing'],
  [28,'الْحَكَمُ','Al-Hakam','The Impartial Judge'],[29,'الْعَدْلُ','Al-Adl','The Utterly Just'],[30,'اللَّطِيفُ','Al-Latif','The Subtle & Most Gentle'],
  [31,'الْخَبِيرُ','Al-Khabir','The All-Aware'],[32,'الْحَلِيمُ','Al-Halim','The Most Forbearing'],[33,'الْعَظِيمُ','Al-Azim','The Magnificent'],
  [34,'الْغَفُورُ','Al-Ghafur','The Great Forgiver'],[35,'الشَّكُورُ','Ash-Shakur','The Most Appreciative'],[36,'الْعَلِيُّ','Al-Aliyy','The Most High'],
  [37,'الْكَبِيرُ','Al-Kabir','The Most Great'],[38,'الْحَفِيظُ','Al-Hafiz','The Preserver'],[39,'المُقيِتُ','Al-Muqit','The Sustainer'],
  [40,'الْحسِيبُ','Al-Hasib','The Reckoner'],[41,'الْجَلِيلُ','Al-Jalil','The Majestic'],[42,'الْكَرِيمُ','Al-Karim','The Most Generous'],
  [43,'الرَّقِيبُ','Ar-Raqib','The Watchful'],[44,'الْمُجِيبُ','Al-Mujib','The Responsive Answerer'],[45,'الْوَاسِعُ','Al-Wasi’','The All-Encompassing'],
  [46,'الْحَكِيمُ','Al-Hakim','The All-Wise'],[47,'الْوَدُودُ','Al-Wadud','The Most Loving'],[48,'الْمَجِيدُ','Al-Majid','The Most Glorious'],
  [49,'الْبَاعِثُ','Al-Ba’ith','The Resurrector'],[50,'الشَّهِيدُ','Ash-Shahid','The Universal Witness'],[51,'الْحَقُّ','Al-Haqq','The Absolute Truth'],
  [52,'الْوَكِيلُ','Al-Wakil','The Ultimate Trustee'],[53,'الْقَوِيُّ','Al-Qawiyy','The All-Strong'],[54,'الْمَتِينُ','Al-Matin','The Firm & Steadfast'],
  [55,'الْوَلِيُّ','Al-Waliyy','The Protecting Friend'],[56,'الْحَمِيدُ','Al-Hamid','The Praiseworthy'],[57,'الْمُحْصِي','Al-Muhsi','The All-Enumerating'],
  [58,'الْمُبْدِئُ','Al-Mubdi’','The Originator'],[59,'الْمُعِيدُ','Al-Mu’id','The Restorer'],[60,'الْمُحْيِي','Al-Muhyi','The Giver of Life'],
  [61,'اَلْمُمِيتُ','Al-Mumit','The Creator of Death'],[62,'الْحَيُّ','Al-Hayy','The Ever-Living'],[63,'الْقَيُّومُ','Al-Qayyum','The Self-Subsisting Sustainer'],
  [64,'الْوَاجِدُ','Al-Wajid','The Finder'],[65,'الْمَاجِدُ','Al-Majid','The Illustrious'],[66,'الْواحِدُ','Al-Wahid','The One'],
  [67,'اَلاَحَدُ','Al-Ahad','The Unique One'],[68,'الصَّمَدُ','As-Samad','The Eternal Refuge'],[69,'الْقَادِرُ','Al-Qadir','The Omnipotent'],
  [70,'الْمُقْتَدِرُ','Al-Muqtadir','The All-Determiner'],[71,'الْمُقَدِّمُ','Al-Muqaddim','The Expediter'],[72,'الْمُؤَخِّرُ','Al-Mu’akhkhir','The Delayer'],
  [73,'الأوَّلُ','Al-Awwal','The First'],[74,'الآخِرُ','Al-Akhir','The Last'],[75,'الظَّاهِرُ','Az-Zahir','The Manifest'],
  [76,'الْبَاطِنُ','Al-Batin','The Hidden'],[77,'الْوَالِي','Al-Wali','The Sole Governor'],[78,'الْمُتَعَالِي','Al-Muta’ali','The Self-Exalted'],
  [79,'الْبَرُّ','Al-Barr','The Source of Goodness'],[80,'التَّوَّابُ','At-Tawwab','The Ever-Relenting Acceptor of Repentance'],[81,'الْمُنْتَقِمُ','Al-Muntaqim','The Avenger'],
  [82,'العَفُوُّ','Al-Afuww','The Pardoner'],[83,'الرَّؤُوفُ','Ar-Ra’uf','The Most Kind & Tender'],[84,'مَالِكُ الْمُلْكِ','Malik-ul-Mulk','Owner of All Sovereignty'],
  [85,'ذُوالْجَلاَلِ وَالإكْرَامِ','Dhul-Jalali wal-Ikram','Lord of Majesty & Generosity'],[86,'الْمُقْسِطُ','Al-Muqsit','The Equitable'],[87,'الْجَامِعُ','Al-Jami’','The Gatherer'],
  [88,'الْغَنِيُّ','Al-Ghaniyy','The Self-Sufficient'],[89,'الْمُغْنِي','Al-Mughni','The Enricher'],[90,'اَلْمَانِعُ','Al-Mani’','The Preventer'],
  [91,'الضَّارَّ','Ad-Darr','The Distresser (by Wisdom)'],[92,'النَّافِعُ','An-Nafi’','The Creator of Benefit'],[93,'النُّورُ','An-Nur','The Light'],
  [94,'الْهَادِي','Al-Hadi','The Guide'],[95,'الْبَدِيعُ','Al-Badi’','The Incomparable Originator'],[96,'اَلْبَاقِي','Al-Baqi','The Everlasting'],
  [97,'الْوَارِثُ','Al-Warith','The Inheritor'],[98,'الرَّشِيدُ','Ar-Rashid','The Guide to the Right Path'],[99,'الصَّبُورُ','As-Sabur','The Most Patient']
];

const CURATED_BOOKS = {
  asma_ul_husna: {
    id: 'asma_ul_husna',
    shelf: 'aqeedah',
    order: 1,
    title: '99 Names of Allah (Asma ul-Husna)',
    subtitle: 'Know Your Lord — Arabic, transliteration & meaning',
    badge: 'Aqeedah • Step 1',
    chapters: ASMA_UL_HUSNA.map(([num, ar, translit, meaning]) => ({
      id: `name_${num}`,
      title: `${num}. ${translit}`,
      category: 'Names of Allah',
      arabic: ar,
      body: `${translit} — ${meaning}. Reflect on calling upon Allah by this name in your daily Du’a.`,
      reference: `Asma ul-Husna #${num}`
    }))
  },
  aqeedah_foundations: {
    id: 'aqeedah_foundations',
    shelf: 'aqeedah',
    order: 2,
    title: 'Foundations of Islamic Creed',
    subtitle: 'Clear step-by-step introduction to Tawhid & Iman',
    badge: 'Aqeedah • Step 2',
    chapters: [
      {
        id: 'aq_1',
        category: 'Core Belief',
        title: '1. Pure Monotheism (Tawhid)',
        arabic: 'قُلْ هُوَ ٱللَّهُ أَحَدٌ',
        body: 'Islam begins with knowing Allah as One — without partner, child, rival, or equal. Tawhid rests on three pillars: affirming Allah alone creates and sustains the universe (Rububiyyah), directing all worship and prayer to Him alone (Uluhiyyah), and affirming His perfection in His Names and Attributes as He revealed them.',
        reference: 'Surah Al-Ikhlas, Ayah 1–4'
      },
      {
        id: 'aq_2',
        category: 'Core Belief',
        title: '2. The Six Pillars of Iman (Faith)',
        arabic: 'آمَنَ ٱلرَّسُولُ بِمَآ أُنزِلَ إِلَيْهِ مِن رَّبِّهِۦ وَٱلْمُؤْمِنُونَ',
        body: 'As taught in the Hadith of Jibril: belief in (1) Allah, (2) His Angels, (3) His Revealed Books (Torah, Psalms, Gospel in original form, and the preserved Qur’an), (4) His Messengers from Adam through Noah, Abraham, Moses, Jesus, and Muhammad ﷺ, (5) the Day of Judgment, and (6) Divine Decree (Qadr) — knowing God’s wisdom encompasses good and hardship while humans remain accountable for their choices.',
        reference: 'Sahih Muslim #8'
      },
      {
        id: 'aq_3',
        category: 'Core Belief',
        title: '3. The Three Fundamental Questions',
        arabic: 'مَنْ رَبُّكَ؟ وَمَا دِينُكَ؟ وَمَنْ نَبِيُّكَ؟',
        body: 'Classical scholars summarize essential personal creed through three clear anchors: Who is your Lord? (Allah, who nurtured me and all worlds by His grace.) What is your religion? (Islam — peaceful submission to Allah through monotheism and obedience.) Who is your Prophet? (Muhammad ﷺ, the final Messenger sent as a mercy to all creation.)',
        reference: 'Al-Usul ath-Thalatha (Summary)'
      }
    ]
  },
  fiqh_worship: {
    id: 'fiqh_worship',
    shelf: 'fiqh',
    order: 1,
    title: 'Fiqh of Everyday Worship',
    subtitle: 'Ordered classically with Hanafi, Shafi’i, Maliki & Hanbali notes',
    badge: 'Fiqh • Practical Guide',
    supportsMadhhab: true,
    chapters: [
      {
        id: 'fq_1',
        category: '1. Taharah (Purification)',
        title: 'Essentials of Wudu (Ablution)',
        body: 'Wudu cleanses the body and heart before Salah. Agreed essentials include washing the face, arms including elbows, wiping the head, and washing the feet up to the ankles.',
        madhhabNotes: {
          general: 'All four Sunni schools agree on the four Quranic pillars of Wudu (Surah Al-Ma’idah 5:6). Rinsing the mouth and nose, ears, and order are emphasized across the Sunnah.',
          hanafi: 'Hanafi school lists 4 fard acts (face, arms with elbows, 1/4 head wipe, feet with ankles). Bleeding that flows from a wound breaks Wudu; mere touch of a spouse does not.',
          shafii: 'Shafi’i school adds intention (niyyah) and proper sequence (tartib) as fard (6 pillars total). Direct skin-to-skin touch with a non-mahram spouse breaks Wudu.',
          maliki: 'Maliki school emphasizes continuity (muwalat), rubbing (dalk), intention, and wiping the entire head. Touching a spouse breaks Wudu if accompanied by pleasure.',
          hanbali: 'Hanbali school requires intention, tartib, continuity, rinsing mouth/nose, and wiping the entire head and ears. Camel meat also breaks Wudu in the Hanbali view.'
        },
        reference: 'Surah Al-Ma’idah, Ayah 6'
      },
      {
        id: 'fq_2',
        category: '2. Salah (Prayer)',
        title: 'The Five Daily Prayers & Inner Focus',
        body: 'Salah is the daily pillar connecting the servant directly to Allah five times a day: Fajr (2), Dhuhr (4), Asr (4), Maghrib (3), and Isha (4). Standing, reciting Al-Fatihah, bowing (Ruku’), prostrating (Sujud), and tranquil composure (Tuma’ninah) form its spine.',
        madhhabNotes: {
          general: 'All schools stress humility (Khushu’) and establishing each prayer within its prescribed astronomical window.',
          hanafi: 'Asr begins when an object’s shadow equals twice its length (plus noon shadow). The Imam’s recitation suffices for the follower in congregation.',
          shafii: 'Asr begins at 1x shadow length. Reciting Surah Al-Fatihah is obligatory for the follower even behind the Imam.',
          maliki: 'Asr begins at 1x shadow length. Hands may be placed at the sides (sadl) or folded, and congregation follows the Imam’s loud recitation.',
          hanbali: 'Asr begins at 1x shadow length. Reciting silently during quiet prayers and listening during loud prayers is required.'
        },
        reference: 'Sahih al-Bukhari #528 • Sahih Muslim #667'
      },
      {
        id: 'fq_3',
        category: '3. Zakat (Charity)',
        title: 'Purifying Wealth at 2.5%',
        body: 'Zakat is obligatory once net zakatable wealth remains above Nisab for one full lunar year (Hawl). Payable rate is 2.5% of net zakatable assets (cash, savings, gold/silver, trade inventory, and zakatable portion of investments).',
        madhhabNotes: {
          general: 'Use our transparent Zakat Calculator inside Tools to see every step of your calculation.',
          hanafi: 'Hanafi school typically uses the lower Silver Nisab (more protective of the poor) and considers worn gold/silver jewelry zakatable.',
          shafii: 'Shafi’i school often exempts ordinary, moderate personal-use jewelry from Zakat and counts Gold Nisab (approx. 85–87g) commonly.',
          maliki: 'Maliki school exempts permissible personal-use jewelry and follows careful debt deduction rules on immediate debts.',
          hanbali: 'Hanbali school exempts ordinary personal jewelry and allows deducting debts that reduce net assets below Nisab.'
        },
        reference: 'Surah At-Tawbah, Ayah 60 • Sahih al-Bukhari #1395'
      },
      {
        id: 'fq_4',
        category: '4. Sawm (Fasting)',
        title: 'Ramadan & Voluntary Sunnah Fasts',
        body: 'Fasting from true dawn (Fajr) until sunset (Maghrib) cultivates Taqwa, patience, and empathy for the poor. Eating/drinking intentionally breaks the fast; honest forgetfulness does not break the fast.',
        madhhabNotes: {
          general: 'Travelers, the ill, pregnant/nursing mothers fearing harm, and the elderly unable to fast are given merciful Quranic concessions (make-up days or Fidyah).',
          hanafi: 'A single daytime intention before solar midpoint suffices for Ramadan; breaking a fast with food/drink deliberately requires Qada (and Kaffarah if no excuse).',
          shafii: 'Renewing intention each night of Ramadan before Fajr is required.',
          maliki: 'One intention at the start of Ramadan covers the entire month if unbroken.',
          hanbali: 'Nightly intention is required for obligatory fasts before Fajr.'
        },
        reference: 'Surah Al-Baqarah, Ayah 183–185'
      },
      {
        id: 'fq_5',
        category: '5. Hajj & Umrah',
        title: 'The Journey of Equality & Humility',
        body: 'Hajj is obligatory once in a lifetime for every adult Muslim who is physically and financially able. Core pillars: Ihram (intention), Standing at Arafah, Tawaf al-Ifadah, and Sa’i between Safa and Marwah.',
        madhhabNotes: {
          general: 'All four schools agree that standing at Arafah is the heart of Hajj (“Al-Hajj Arafah”).',
          hanafi: 'Hair trimming/shaving and Farewell Tawaf (Wida’) are wajib duties.',
          shafii: 'Tawaf, Sa’i, Arafah, Ihram, and hair cutting/shaving are integral pillars.',
          maliki: 'Emphasizes clear intention at Miqat and sequential completeness.',
          hanbali: 'Mirrors the broad consensus; staying at Muzdalifah and pelting Jamarat are essential obligations.'
        },
        reference: 'Surah Ali Imran, Ayah 97'
      }
    ]
  },
  seerah_timeline: {
    id: 'seerah_timeline',
    shelf: 'seerah',
    order: 1,
    title: 'Seerah & Early Islamic Timeline',
    subtitle: 'Life of Prophet Muhammad ﷺ in chronological order',
    badge: 'Seerah • Chronological',
    chapters: [
      { id: 'sr_1', category: '570 CE', title: '1. Birth in Makkah & Youth (As-Sadiq al-Amin)', body: 'Born in the Year of the Elephant into Banu Hashim, raised as an orphan by his grandfather and uncle. Known throughout Makkah before prophethood as “The Truthful, The Trustworthy” (As-Sadiq al-Amin).', reference: 'Early Seerah Chronology' },
      { id: 'sr_2', category: '610 CE', title: '2. First Revelation in Cave Hira', body: 'At age 40, the Angel Jibril descended with the opening words of Surah Al-Alaq: “Read in the name of your Lord who created.” Khadijah (may Allah be pleased with her) comforted him and became the first believer.', reference: 'Sahih al-Bukhari #3 • Surah Al-Alaq 96:1–5' },
      { id: 'sr_3', category: '613–621 CE', title: '3. Patience in Makkah & Isra wal-Mi’raj', body: 'For 13 years the early Muslims endured boycotts and persecution with unshakeable patience. During the Year of Sorrow, Allah honored the Prophet ﷺ with the Night Journey and Ascension (Al-Isra wal-Mi’raj), where the five daily prayers were gifted.', reference: 'Surah Al-Isra, Ayah 1 • Sahih al-Bukhari #3887' },
      { id: 'sr_4', category: '622 CE', title: '4. The Hijrah to Madinah', body: 'Migrating to Yathrib (renamed Al-Madinah al-Munawwarah), the Prophet ﷺ established the Masjid an-Nabawi, united the Muhajirun and Ansar in brotherhood, and drafted the historic Charter of Madinah protecting diverse communities.', reference: 'Sahih al-Bukhari #3906' },
      { id: 'sr_5', category: '630 CE', title: '5. Peaceful Conquest of Makkah & Mercy', body: 'Returning after years of exile with 10,000 companions, the Prophet ﷺ declared universal amnesty to his former persecutors: “Go, for you are free.” Hearts entered Islam in waves through mercy, not vengeance.', reference: 'Surah An-Nasr 110:1–3' },
      { id: 'sr_6', category: '632 CE', title: '6. The Farewell Sermon (Khutbat al-Wada’)', body: 'Addressing over 100,000 pilgrims at Arafah, he proclaimed universal human dignity: “An Arab has no superiority over a non-Arab, nor a white person over a black person, except by Taqwa (piety and good character).”', reference: 'Musnad Ahmad #23489 • Sahih Muslim #1218' },
      { id: 'sr_7', category: '632–661 CE', title: '7. The Four Rightly Guided Caliphs', body: 'Abu Bakr As-Siddiq (unity & preserving the Qur’an), Umar ibn Al-Khattab (justice & welfare systems), Uthman ibn Affan (standardizing the written Mushaf across lands), and Ali ibn Abi Talib (knowledge & courage).', reference: 'Early Islamic History' }
    ]
  },
  tazkiyah_heart: {
    id: 'tazkiyah_heart',
    shelf: 'tazkiyah',
    order: 1,
    title: 'Tazkiyah — Purification of the Heart',
    subtitle: 'Healing anxiety, envy, pride & distractions',
    badge: 'Tazkiyah • Spiritual Care',
    chapters: [
      { id: 'tz_1', category: 'Heart Cure', title: 'Finding Stillness in Allah’s Remembrance', arabic: 'أَلَا بِذِكْرِ ٱللَّهِ تَطْمَئِنُّ ٱلْقُلُوبُ', body: 'Restlessness often grows when the heart seeks infinite comfort in finite things. Daily Dhikr, unhurried Salah, and quiet reflection realign the heart with its Creator.', reference: 'Surah Ar-Ra’d, Ayah 28' },
      { id: 'tz_2', category: 'Heart Cure', title: 'Curing Envy (Hasad) & Comparison', body: 'Remind yourself daily that Allah’s distribution is grounded in infinite wisdom. Whenever you admire someone’s blessing, say “Allahumma barik” (May Allah bless them) and ask Allah for what is best for you.', reference: 'Sahih Muslim #2564' },
      { id: 'tz_3', category: 'Heart Cure', title: 'Guarding the Tongue in a Digital Age', body: 'Every comment, message, and rumor carries weight. Apply the Prophetic filter before speaking or posting: Is it true? Is it kind? Is it necessary?', reference: 'Sahih al-Bukhari #6018' }
    ]
  },
  mood_duas: {
    id: 'mood_duas',
    shelf: 'tazkiyah',
    order: 2,
    title: 'Mood & Situation Du’a Finder',
    subtitle: 'Authentic prophetic supplications for how you feel today',
    badge: 'Daily Relief • Verified',
    chapters: [
      { id: 'md_anxious', category: 'Anxious / Stressed', title: 'When Feeling Anxious or Overwhelmed', arabic: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْهَمِّ وَالْحَزَنِ، وَالْعَجْزِ وَالْكَسَلِ، وَالْبُخْلِ وَالْجُبْنِ، وَضَلَعِ الدَّيْنِ وَغَلَبَةِ الرِّجَالِ', body: 'O Allah, I seek refuge in You from anxiety and grief, from weakness and laziness, from miserliness and cowardice, and from being overcome by debt and oppression.', reference: 'Sahih al-Bukhari #6369' },
      { id: 'md_sad', category: 'Sad / Grieving', title: 'In Grief, Loss, or Heartache', arabic: 'إِنَّا للهِ وَإِنَّا إِلَيْهِ رَاجِعُونَ، اللَّهُمَّ أْجُرْنِي فِي مُصِيبَتِي وَأَخْلِفْ لِي خَيْرًا مِنْهَا', body: 'Indeed we belong to Allah and to Him we return. O Allah, reward me in my affliction and replace it with something better.', reference: 'Sahih Muslim #918' },
      { id: 'md_debt', category: 'Debt / Provision', title: 'Seeking Halal Provision & Relief From Debt', arabic: 'اللَّهُمَّ اكْفِنِي بِحَلالِكَ عَنْ حَرَامِكَ، وَأَغْنِنِي بِفَضْلِكَ عَمَّنْ سِوَاكَ', body: 'O Allah, suffice me with what You have made lawful against what You have forbidden, and enrich me by Your grace so I need no one besides You.', reference: 'Jami at-Tirmidhi #3563' },
      { id: 'md_grateful', category: 'Grateful', title: 'Thankfulness & Contentment', arabic: 'اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ', body: 'O Allah, help me to remember You, to be grateful to You, and to worship You in the best manner.', reference: 'Sunan Abi Dawud #1522' },
      { id: 'md_forgiveness', category: 'Seeking Forgiveness', title: 'Du’a of Prophet Yunus (When Feeling Trapped)', arabic: 'لَّآ إِلَٰهَ إِلَّآ أَنتَ سُبْحَٰنَكَ إِنِّى كُنتُ مِنَ ٱلظَّٰلِمِينَ', body: 'There is no deity worthy of worship except You; exalted are You. Indeed, I have been of the wrongdoers. No Muslim calls upon Allah with this in hardship except that Allah responds.', reference: 'Surah Al-Anbiya 21:87 • Tirmidhi #3505' },
      { id: 'md_decision', category: 'Decision / Istikharah', title: 'When Making a Big Life Decision', arabic: 'اللَّهُمَّ إِنِّي أَسْتَخِيرُكَ بِعِلْمِكَ، وَأَسْتَقْدِرُكَ بِقُدْرَتِكَ', body: 'Perform two voluntary rak’ahs and ask Allah for guidance: if this matter is good for my faith, livelihood, and ultimate outcome, decree it for me; if not, turn it away and replace it with better.', reference: 'Sahih al-Bukhari #1162' },
      { id: 'md_sick', category: 'Sick / Healing', title: 'Asking Allah for Complete Healing (Shifa)', arabic: 'اللَّهُمَّ رَبَّ النَّاسِ أَذْهِبِ الْبَاسَ، اشْفِهِ وَأَنْتَ الشَّافِي، لا شِفَاءَ إِلا شِفَاؤُكَ', body: 'O Allah, Lord of humanity, remove the hardship and grant healing, for You are the Healer; there is no cure except Your cure — a healing leaving no illness behind.', reference: 'Sahih al-Bukhari #5743' },
      { id: 'md_exam', category: 'Focus / Exams', title: 'Seeking Ease & Clarity of Mind', arabic: 'رَبِّ ٱشْرَحْ لِى صَدْرِى وَيَسِّرْ لِىٓ أَمْرِى', body: 'My Lord, expand for me my chest (grant peace & confidence) and ease for me my task. (Also: “Rabbi zidni ilma” — My Lord, increase me in knowledge.)', reference: 'Surah Ta-Ha 20:25–26, 20:114' }
    ]
  },
  explore_islam_guides: {
    id: 'explore_islam_guides',
    shelf: 'explore',
    order: 1,
    title: 'Explore Islam — Clear Answers for Seekers',
    subtitle: 'Friendly, jargon-free guides for non-Muslims & new converts',
    badge: 'Non-Muslim Friendly',
    chapters: [
      { id: 'ex_1', category: 'Start Here', title: '1. Who Is Allah & What Do Muslims Believe?', body: '“Allah” is simply the Arabic word for God — the exact same word used by Arabic-speaking Christians and Jews. Islam teaches pure monotheism: one Creator, infinitely merciful, wise, and directly reachable without any intermediary or priest. Anyone can pray to God directly from the heart.', reference: 'Surah Al-Baqarah 2:186' },
      { id: 'ex_2', category: 'Authenticity', title: '2. How Do We Know the Qur’an Was Preserved?', body: 'The Qur’an has been preserved through two independent chains simultaneously: unbroken oral memorization by millions of people in every generation (Huffaz) and early 7th-century written manuscripts (such as the Birmingham folio, radiocarbon-dated to the earliest era of Islam) matching today’s text word-for-word.', reference: 'Surah Al-Hijr 15:9' },
      { id: 'ex_3', category: 'Comparative Faith', title: '3. Jesus (Isa) in Islam', body: 'Muslims deeply love and revere Jesus as a mighty Messenger, the Messiah, born miraculously to the Virgin Mary, performing miracles by God’s permission. A whole chapter of the Qur’an is named after Mary (Surah Maryam). Muslims view him as a righteous prophet calling people to worship the One God.', reference: 'Surah Maryam 19:16–36' },
      { id: 'ex_4', category: 'Philosophy', title: '4. Why Does a Merciful God Allow Suffering?', body: 'Islam views this world not as the final paradise, but as a meaningful arena of moral choice, spiritual growth, and testing. Free will allows genuine love and courage, while God promises absolute justice and infinite compensation in the Hereafter for every atom of patience and pain.', reference: 'Surah Al-Baqarah 2:155–157' },
      { id: 'ex_5', category: 'New Muslim Path', title: '5. 30-Day Gentle Roadmap If You Accept Islam', body: 'You do not have to master everything overnight! Week 1: Focus on knowing Allah and your first daily prayers using cue cards. Week 2: Learn Wudu and Surah Al-Fatihah gently. Week 3: Explore character, honesty, and peace with family. Week 4: Connect with a welcoming local mosque or mentor.', reference: 'Progressive Guidance' }
    ]
  }
};

const LEARNING_TRACKS = [
  { id: 'track_new_muslim', title: 'New to Islam: 30-Day Path', subtitle: 'Zero overwhelm — step-by-step beliefs, Salah & Quran', targetType: 'book', targetId: 'explore_islam_guides', steps: 5 },
  { id: 'track_nawawi', title: '40 Nawawi Foundations', subtitle: 'The 42 timeless Prophetic principles every Muslim should know', targetType: 'hadith', targetId: 'nawawi40', steps: 42 },
  { id: 'track_salah', title: 'Perfecting Daily Worship', subtitle: 'Taharah, Salah, Zakat & Sawm by Madhhab', targetType: 'book', targetId: 'fiqh_worship', steps: 5 },
  { id: 'track_heart', title: 'Healing the Heart', subtitle: 'Tazkiyah reflections + authentic Mood Du’as', targetType: 'book', targetId: 'mood_duas', steps: 8 }
];

const HADITH_COLLECTION_META = [
  { id: 'nawawi40', tier: 1, tierLabel: 'Start Here • Essential Compilations', title: '40 Hadith an-Nawawi', arabicTitle: 'الأربعون النووية', subtitle: 'Core foundations of faith & character (42 hadiths)', count: NAWAWI_40.length, source: 'curated' },
  { id: 'riyad', tier: 1, tierLabel: 'Start Here • Essential Compilations', title: 'Riyad as-Salihin', arabicTitle: 'رياض الصالحين', subtitle: 'Selected thematic chapters on character & devotion', count: RIYAD_AS_SALIHIN.length, source: 'curated' },
  { id: 'hisn', tier: 1, tierLabel: 'Start Here • Essential Compilations', title: 'Hisn al-Muslim (Du’as)', arabicTitle: 'حصن المسلم', subtitle: 'Fortress of the Muslim — daily authentic supplications', count: HISN_AL_MUSLIM.length, source: 'curated' },
  { id: 'bukhari', tier: 2, tierLabel: 'As-Sahihayn • Highest Authenticity', title: 'Sahih al-Bukhari', arabicTitle: 'صحيح البخاري', subtitle: 'Full canonical collection indexed on NoorPath VPS', count: 7277, source: 'corpus' },
  { id: 'muslim', tier: 2, tierLabel: 'As-Sahihayn • Highest Authenticity', title: 'Sahih Muslim', arabicTitle: 'صحيح مسلم', subtitle: 'Full canonical collection indexed on NoorPath VPS', count: 7663, source: 'corpus' },
  { id: 'abudawud', tier: 3, tierLabel: 'As-Sunan al-Arba’ah • The Four Sunan', title: 'Sunan Abi Dawud', arabicTitle: 'سنن أبي داود', subtitle: 'Legal & practical prophetic traditions (graded)', count: 4000, source: 'corpus' },
  { id: 'tirmidhi', tier: 3, tierLabel: 'As-Sunan al-Arba’ah • The Four Sunan', title: 'Jami’ at-Tirmidhi', arabicTitle: 'جامع الترمذي', subtitle: 'Fiqh & character traditions with scholarly grading', count: 4000, source: 'corpus' },
  { id: 'nasai', tier: 3, tierLabel: 'As-Sunan al-Arba’ah • The Four Sunan', title: 'Sunan an-Nasa’i', arabicTitle: 'سنن النسائي', subtitle: 'Rigorous chain verification across daily worship', count: 4000, source: 'corpus' },
  { id: 'ibnmajah', tier: 3, tierLabel: 'As-Sunan al-Arba’ah • The Four Sunan', title: 'Sunan Ibn Majah', arabicTitle: 'سنن ابن ماجه', subtitle: 'Unique narrations completing the Six Canonical Books', count: 4000, source: 'corpus' }
];

module.exports = {
  NAWAWI_40,
  RIYAD_AS_SALIHIN,
  HISN_AL_MUSLIM,
  CURATED_BOOKS,
  LEARNING_TRACKS,
  HADITH_COLLECTION_META
};
