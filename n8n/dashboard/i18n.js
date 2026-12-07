// English version of the dashboard (7 Dec 2026). The pages are written in Arabic; when a person picks English
// («عربي / English» in the side menu, kept per sign-in in "UserPreference"), the finished page is translated here:
// every text node and the placeholder / aria-label / title / alt / data-l / label attributes, plus the messages in the
// page's scripts. Text that came from the emails (titles, entity names, people, comments) is not in these lists, so it
// stays as written. Fixed labels, statuses, project types and the legal affairs' departments are translated.
// Always "Average" for «متوسط» (mean), never "Median".
const I18N_AR = /[؀-ۿ]/;
const I18N_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const I18N_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const I18N_MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const I18N_EXACT = {
  // Agent quality page («جودة الوكيل»).
  'جودة الوكيل': 'Agent quality', 'جودة الوكيل والاستخدام': 'Agent quality and usage',
  'مدى فهم الوكيل للرسائل وتصنيفها وربطها بالمشاريع، وما صححه المستخدمون أو رفضوه': 'How well the agent understands, classifies and matches emails to projects, and what people corrected or rejected',
  'آخر 7 أيام': 'Last 7 days', 'تاريخ الورود أول مرة': 'First received', 'رسائل عولجت': 'Emails processed', 'لا توجد بيانات للمقارنة بالفترة السابقة': 'No data to compare with the previous period',
  'دون تغيير عن الفترة السابقة': 'No change from the previous period', 'طُبّقت تلقائياً': 'Applied automatically', 'دقة الحقول': 'Field accuracy',
  'دقة التصنيف': 'Classification accuracy', 'دقة الربط': 'Matching accuracy', 'متوسط زمن المراجعة': 'Average review time',
  'من ورود الرسالة حتى قرار المراجع': 'From the email arriving to the reviewer\'s decision', 'الفهم: دقة كل حقل': 'Understanding: accuracy per field',
  'نسبة القيم التي اعتمدها المراجع كما اقترحها الوكيل': 'Share of values the reviewer approved as the agent suggested',
  'المشروع المرتبط': 'Linked project', 'نوع الرسالة (جديد أو تحديث)': 'Email kind (new or update)',
  'الأعمدة الأقل من 90% بلون مختلف لأنها تحتاج تحسين التعليمات.': 'Bars under 90% are in a different colour because the instructions need improving there.',
  'لا توجد رسائل رُوجعت واعتُمدت في هذه الفترة بعد. تظهر الدقة بعد أول مراجعة.': 'No emails were reviewed and approved in this period yet. Accuracy shows after the first review.',
  'الربط بالمشاريع': 'Matching to projects', 'نتيجة كل رسالة بعد المراجعة البشرية': 'Result of each email after human review',
  'ربط صحيح': 'Correct match', 'رُبطت بمشروع خاطئ': 'Matched to the wrong project', 'ربط فائت (كانت ستُنشئ مشروعاً مكرراً)': 'Missed match (would have created a duplicate project)',
  'رُبطت بمشروع والصحيح مشروع جديد': 'Matched to a project, but it was a new one', 'لا توجد رسائل رُوجعت في هذه الفترة بعد.': 'No emails were reviewed in this period yet.',
  'أخطاء التصنيف الأكثر تكراراً': 'Most frequent classification errors', 'اقترح الوكيل': 'Agent suggested', 'النوع الصحيح': 'Correct type', 'مرات': 'Times',
  'لم يصحّح المراجعون نوع أي مشروع في هذه الفترة.': 'Reviewers corrected no project type in this period.',
  'دقة الحقول أسبوعياً': 'Field accuracy by week', 'النسبة المئوية، آخر 8 أسابيع، مع خط المستهدف 90%': 'Percentage over the last 8 weeks, with the 90% target line', 'المستهدف': 'Target',
  'المحور يبدأ من 50%. كل نقطة أسبوع يبدأ يوم الاثنين؛ الأسابيع بلا مراجعات لا نقطة لها.': 'The axis starts at 50%. Each point is a week starting on Monday; weeks without reviews have no point.',
  'لا توجد مراجعات في آخر 8 أسابيع بعد.': 'No reviews in the last 8 weeks yet.',
  'تعديلات المستخدمين ورفضهم': 'User edits and rejections', 'من قائمة المراجعة ومن «تعديل المشروع»': 'From the review queue and «Edit project»',
  'عُدّلت قبل اعتمادها': 'Edited before approval', 'رُفضت (استُبعدت)': 'Rejected (dismissed)', 'تعديلات بعد الحفظ': 'Edits after saving',
  'المستخدم': 'User', 'راجع': 'Reviewed', 'عدّل': 'Edited', 'استبعد': 'Rejected', 'تعديلات المشاريع': 'Project edits', 'أكثر حقل عُدّل': 'Most edited field',
  'لم يراجع أحد رسائل أو يعدّل مشاريع في هذه الفترة.': 'Nobody reviewed emails or edited projects in this period.',
  'آخر التصحيحات في المراجعة': 'Latest corrections in review', 'قبل': 'Before', 'بعد': 'After', 'بواسطة': 'By', 'لا توجد تصحيحات في هذه الفترة.': 'No corrections in this period.',
  'أسباب الرفض': 'Reasons for rejection', 'القراءة والاستخدام وصحة التشغيل': 'Reading, usage and run health', 'رسائل يومياً (متوسط)': 'Emails per day (average)',
  'قُرئت كاملة': 'Read in full', 'تعذّرت قراءتها أو تطبيقها': 'Could not be read or applied', 'ملفات PDF قُرئ أولها فقط': 'PDFs read only in part',
  'زمن استجابة النموذج والرموز المستهلكة لا يسجلهما سير العمل بعد، فلا تظهر هنا.': 'The workflow does not record the model\'s response time or tokens used yet, so they are not shown here.',
  'آخر الرسائل': 'Latest emails', 'للمراجعة': 'For review', 'طُبّقت': 'Applied', 'تعذّرت': 'Failed', 'استُبعدت': 'Dismissed', 'ليست عن مشروع': 'Not about a project',
  'طُبّقت بعد المراجعة': 'Applied after review', 'رسالة قد تخص مشروعاً سرياً': 'An email that may be about a confidential project', 'لم تصل رسائل في هذه الفترة.': 'No emails arrived in this period.',
  'المساعد في المحادثات': 'The assistant in conversations', 'إجابات': 'Answers', 'مفيدة': 'Helpful', 'تعذّرت الإجابة': 'Could not answer',
  'ملاحظات المختبرين عن الرسائل والمشاريع': 'Testers\' feedback about emails and projects', 'كل الملاحظات في «متابعة الملاحظات»': 'All feedback in «Feedback tracking»',
  'لا توجد ملاحظات مفتوحة عن قائمة المراجعة أو صفحات المشاريع.': 'No open feedback about the review queue or project pages.',
  'تقييم الإجابات بـ 👍 و 👎': 'answers rated with 👍 and 👎',
  'الدقة تُحسب من الرسائل التي راجعها شخص: يُقارن ما اقترحه الوكيل بما اعتُمد. الرسائل التي طُبّقت تلقائياً لا تدخل في الدقة إلا إذا عُدّل المشروع بعدها («تعديلات بعد الحفظ»). المقارنة بالفترة السابقة للمدة نفسها. الرسائل التي قد تخص مشاريع سرية تُحسب في الأرقام ولا تظهر عناوينها.': 'Accuracy is measured on the emails a person reviewed: what the agent suggested is compared with what was approved. Emails applied automatically count toward accuracy only if the project was edited afterwards («Edits after saving»). The comparison is with the previous period of the same length. Emails that may be about confidential projects are counted in the figures, but their subjects are not shown.',
  // Frame, menu, sign-in
  'لوحة متابعة المشاريع التشريعية': 'Legislative Projects Dashboard', 'متتبع المشاريع القانونية': 'Legal Projects Tracker',
  'الشؤون القانونية والتشريعات': 'Legal Affairs and Legislation', 'القائمة': 'Menu', 'القائمة الرئيسية': 'Main menu',
  'لوحة المتابعة': 'Dashboard', 'المشاريع': 'Projects', 'قائمة المراجعة': 'Review queue', 'المحادثات': 'Conversations',
  'فريق العمل': 'Team', 'متابعة الملاحظات': 'Feedback tracking', 'إرسال ملاحظة': 'Send feedback', 'تسجيل الخروج': 'Sign out',
  'تسجيل الدخول': 'Sign in', 'سجّل الدخول لعرض اللوحة': 'Sign in to view the dashboard', 'اسم المستخدم': 'Username', 'كلمة المرور': 'Password', 'دخول': 'Sign in',
  'تم تسجيل الخروج.': 'You have signed out.', 'اسم المستخدم أو كلمة المرور غير صحيحة.': 'The username or password is incorrect.',
  'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.': 'Your session has ended. Please sign in again.',
  'لم تُضبط كلمة المرور بعد: عدّل عقدة «Login settings» في n8n.': 'No password has been set yet: edit the «Login settings» node in n8n.',
  'اللغة': 'Language', 'عرض اللوحة بالعربية': 'Show the dashboard in Arabic',
  // Waiting places, statuses, kinds, types, departments
  'لدى الشؤون القانونية والتشريعات': 'With Legal Affairs and Legislation', 'لدى الشؤون القانونية': 'With Legal Affairs', 'مع الجهة': 'With the entity',
  'مع القطاع': 'With the sector', 'موقوف': 'On hold', 'موقوفة': 'On hold', 'منجز': 'Completed', 'قيد الدراسة': 'Under study', 'قيد الإجراء': 'In progress',
  'مغلق': 'Closed', 'صدر': 'Issued', 'انتهى': 'Finished', 'تشريعي': 'Legislative', 'غير تشريعي': 'Non-legislative',
  'دراسة التشريعات': 'Legislation study', 'طلب رأي أو قوانين أو مستندات': 'Request for an opinion, laws or documents',
  'طلب آراء تشريعية أو موافاتهم بقوانين أو مستندات': 'Request for legislative opinions or for laws or documents',
  'طلب آراء تشريعية أو موافاة بقوانين أو مستندات': 'Request for legislative opinions or for laws or documents',
  'القوانين': 'Laws', 'المراسيم الأميرية': 'Emiri decrees', 'حاكم أبوظبي': 'Ruler of Abu Dhabi', 'قرارات رئيس المجلس التنفيذي': 'Executive Council Chairman decisions',
  'قرارات المجلس التنفيذي': 'Executive Council decisions', 'اللوائح': 'Regulations', 'السياسات': 'Policies', 'الأدلة': 'Guides', 'التعاميم': 'Circulars',
  'تشريعات داخلية في المكتب': 'Internal office legislation', 'موضوعات أخرى': 'Other topics', 'الاجتماعات': 'Meetings', 'الدراسات المقارنة': 'Comparative studies',
  'الحلول القانونية المبتكرة': 'Innovative legal solutions',
  'قطاع الاستشارات القانونية': 'Legal Advisory Sector', 'إدارة الاستشارات القانونية': 'Legal Advisory Department', 'إدارة القرارات': 'Decisions Department',
  'قطاع التشريعات': 'Legislation Sector', 'إدارة التشريعات المحلية': 'Local Legislation Department', 'إدارة التشريعات الاتحادية': 'Federal Legislation Department',
  'البريد الإلكتروني': 'Email', 'إعداد داخلي': 'Prepared internally', 'كتاب رسمي': 'Official letter', 'قرار لجنة فرعية': 'Subcommittee decision', 'توجيه': 'Directive',
  'غير محدد': 'Not specified', 'غير محددة': 'Not specified', 'لم يُحدَّد': 'Not set', '—': '—',
  // Landing page
  'هذا العام': 'This year', 'الكل': 'All', 'الفترة': 'Period', 'تؤثر الفترة على البطاقات المعلّمة بها فقط': 'The period only changes the cards marked with it',
  'افتح قائمة المراجعة': 'Open the review queue', 'عرض المشاريع ←': 'View projects →', 'صدر هذا العام': 'Issued this year', 'صدر إجمالاً': 'Issued in total',
  'منذ البداية': 'Since the start', 'بانتظار تعليمات': 'Awaiting instructions', 'متجاوزة لمؤشر مدة الرد': 'Over the response-time target',
  'جولات لم يُرد عليها تخطت المستهدف': 'Unanswered rounds past the target', 'المشاريع المفتوحة': 'Open projects', 'لا توجد مشاريع مفتوحة': 'No open projects',
  'قائمة المتابعة': 'Watch list', 'أقدم المشاريع وأكثرها تجاوزاً للمدة': 'The oldest projects and those furthest past the target', 'كل المشاريع': 'All projects',
  'المرجع': 'Reference', 'المشروع': 'Project', 'النوع': 'Type', 'الجهة': 'Entity', 'الإدارة المختصة': 'Responsible department', 'لدى': 'With',
  'الجولة الحالية': 'Current round', 'العمر (يوم)': 'Age (days)', 'مؤشر مدة الرد على الموضوع': 'Response-time target',
  'من تاريخ الورود إلى تاريخ الرد في كل جولة، بأيام العمل مع استبعاد العطل الرسمية': 'From the date received to the reply in each round, in working days, excluding public holidays',
  'ضمن المؤشر هذا العام:': 'Within target this year:', 'ضمن المؤشر إجمالاً:': 'Within target in total:', 'لا توجد جولات لها مؤشر بعد': 'No rounds with a target yet',
  'رُدّ عليها ضمن المؤشر': 'Answered within target', 'رُدّ عليها بعد المؤشر': 'Answered after the target',
  'ما الفرق بين الطلب التشريعي وغير التشريعي؟': 'What is the difference between a legislative and a non-legislative request?',
  'تشريعي · دراسة التشريعات': 'Legislative · Legislation study',
  'طُلب من المكتب دراسة مشروع أو مسودة (قانون، مرسوم، قرار، لائحة، سياسة، دليل، تعميم) أو مراجعتها أو صياغتها أو إبداء الملاحظات عليها، ولو طُلبت «المرئيات» أو «الرأي» على المشروع المرفق.':
    'The office was asked to study, review, draft or comment on a draft (law, decree, decision, regulation, policy, guide, circular), even when "views" or an "opinion" on the attached draft are requested.',
  'غير تشريعي · طلب آراء تشريعية أو موافاتهم بقوانين أو مستندات': 'Non-legislative · Request for legislative opinions or for laws or documents',
  'طُلب رأي قانوني أو تشريعي في مسألة دون مشروع للدراسة («طلب رأي»، «مدى جواز»، «الاستفسار عن»)، أو طُلب تزويدهم بنسخ من قوانين أو قرارات أو مستندات.':
    'A legal or legislative opinion was requested on a matter with no draft to study ("request for opinion", "whether it is permissible", "enquiry about"), or copies of laws, decisions or documents were requested.',
  'حالة الانتظار حسب الجهة': 'Waiting status by party',
  'المشاريع المفتوحة حسب الجهة التي لديها المشروع الآن، مع متوسط أيام الانتظار. ما لدى الشؤون القانونية والتشريعات وما مع القطاع يُفصَّلان حسب القطاع والإدارة.':
    'Open projects by who has them now, with the average days waiting. Projects with Legal Affairs and Legislation and with the sector are broken down by sector and department.',
  'عرض': 'Show', 'إخفاء': 'Hide', 'التفصيل حسب القطاع والإدارة': 'Breakdown by sector and department', 'أعمار المشاريع المفتوحة': 'Age of open projects',
  'عدد المشاريع حسب المدة منذ أول ورود': 'Number of projects by time since first received', 'المشاريع المفتوحة حسب النوع': 'Open projects by type',
  'مقسمة حسب مكان الانتظار': 'Split by where they are waiting', 'الوارد والمنجز شهرياً': 'Received and completed per month', 'وارد': 'Received',
  'منجز (صدر، انتهى، مغلق)': 'Completed (issued, finished, closed)', 'عبء العمل لكل مستشار': 'Workload per adviser',
  'المشاريع المفتوحة المسندة، وما يعمل عليه كلٌّ منهم من واقع الرسائل': 'Assigned open projects, and what each person works on according to the emails',
  'على ماذا يعمل': 'Working on', 'الجهات الأكثر مشاريع مفتوحة': 'Entities with the most open projects',
  'مع متوسط أيام الانتظار لدى الجهة (أيام تقويمية)': 'With the average days waiting at the entity (calendar days)', 'مفتوحة': 'Open',
  'متوسط الانتظار (يوم)': 'Average wait (days)', 'أيام': 'Days',
  'مدة الجولة بأيام العمل بعد تاريخ الورود حتى الرد أو اليوم، دون السبت والأحد والعطل الرسمية.': 'Round length in working days from the date received to the reply or today, excluding Saturdays, Sundays and public holidays.',
  'مدة الجولة بأيام العمل بعد تاريخ الورود حتى الرد أو اليوم، دون السبت والأحد والعطل الرسمية. أيام الانتظار أيام تقويمية.': 'Round length in working days from the date received to the reply or today, excluding Saturdays, Sundays and public holidays. Days waiting are calendar days.',
  'المشاريع السرية غير معروضة': 'Confidential projects are not shown', 'المشاريع السرية غير مشمولة': 'Confidential projects are not included',
  // Chat
  'اسأل عن مشروع': 'Ask about a project', 'اسأل عن أي مشروع': 'Ask about any project', 'من بيانات اللوحة فقط': 'From the dashboard data only', 'كل المحادثات': 'All conversations',
  'تكبير المحادثة': 'Expand the chat', 'تصغير المحادثة': 'Shrink the chat', 'تكبير المحادثة أو تصغيرها': 'Expand or shrink the chat',
  'مرحباً، أنا المساعد الذكي لمتتبع المشاريع. اسألني عن حالة أي مشروع برقم المرجع أو بالعنوان أو بالجهة.': 'Hello, I am the tracker\'s assistant. Ask me about any project by its reference, title or entity.',
  'ما المشاريع المتأخرة؟': 'Which projects are late?', 'كم مشروعاً مع الجهات؟': 'How many projects are with entities?', 'سؤالك': 'Your question', 'إرسال': 'Send',
  'المساعد الذكي': 'Assistant', 'أسئلتك للمساعد الذكي وإجاباته': 'Your questions to the assistant and its answers', '+ محادثة جديدة': '+ New conversation',
  'محادثة جديدة': 'New conversation', 'اليوم': 'Today', 'أمس': 'Yesterday', 'هذا الأسبوع': 'This week', 'هذا الشهر': 'This month', 'أقدم': 'Older',
  'المحادثات المحفوظة': 'Saved conversations', 'حذف المحادثة': 'Delete conversation', 'للاطلاع دون تعديل': 'Read only', 'نعم، احذف': 'Yes, delete',
  'إعادة التسمية': 'Rename', 'إعادة المحاولة': 'Try again', 'اقتراحات:': 'Suggestions:', 'نسخ': 'Copy', 'مفيدة': 'Helpful', 'غير مفيدة': 'Not helpful',
  'فتح صفحة المشروع ‹': 'Open the project page ›', 'جارٍ التفكير': 'Thinking', 'ما زال المساعد يعمل على الإجابة، قد يستغرق ذلك دقيقة': 'The assistant is still working on the answer; this can take a minute',
  'تأخر الرد أكثر من المعتاد. إن وصلت الإجابة فستُحفظ في «المحادثات».': 'The answer is taking longer than usual. If it arrives, it will be saved in Conversations.',
  'إيقاف الانتظار': 'Stop waiting', 'خيارات المحادثة': 'Conversation options',
  // Projects list
  'بحث': 'Search', 'نوع المشروع': 'Project type', 'كل الأنواع': 'All types', 'القطاع أو الإدارة': 'Sector or department', 'كل القطاعات والإدارات': 'All sectors and departments',
  'تطبيق': 'Apply', '+ تصفية إضافية (الجهة، المستشار)': '+ More filters (entity, adviser)', 'الجهة المعنية': 'Entity', 'كل الجهات': 'All entities', 'المستشار': 'Adviser',
  'كل المستشارين': 'All advisers', 'المرجع ↕': 'Reference ↕', 'عنوان المشروع': 'Project title', 'الجولة الحالية ↕': 'Current round ↕', 'أيام الانتظار ↕': 'Days waiting ↕',
  'أيام الانتظار': 'Days waiting', 'مرفق PDF بانتظار قرارك': 'PDF attachment awaiting your decision', 'العنوان أو المرجع أو الجهة': 'Title, reference or entity',
  'لدى من المشروع': 'Who has the project', 'التصفية الحالية:': 'Current filters:', 'مسح الكل': 'Clear all', 'لا توجد مشاريع تطابق التصفية': 'No projects match the filters',
  'إزالة هذا الشرط': 'Remove this filter', 'المنجزة': 'Completed', 'المتجاوزة للمؤشر': 'Over the target', 'المفتوحة': 'Open',
  // Project page
  '‹ العودة إلى المشاريع': '‹ Back to projects', 'الحالة:': 'Status:', 'تغيير الحالة إلى': 'Change the status to', '(الحالية)': '(current)', 'السبب (اختياري)': 'Reason (optional)',
  'حفظ الحالة': 'Save status', 'تعديل المشروع': 'Edit project', 'الوضع الآن': 'Now', 'التاريخ المستهدف': 'Target date', 'بيانات المشروع': 'Project details',
  'الحالة': 'Status', 'القطاع المعني': 'Sector', 'طابع المشروع': 'Request kind', 'ما الفرق بين التشريعي وغير التشريعي؟': 'What is the difference between legislative and non-legislative?',
  ': دراسة مشروع أو مسودة تشريع أو مراجعتها أو صياغتها أو إبداء الملاحظات عليها.': ': studying, reviewing, drafting or commenting on a draft law or regulation.',
  ': طلب رأي في مسألة دون مشروع، أو طلب نسخ من قوانين أو قرارات أو مستندات.': ': a request for an opinion on a matter with no draft, or for copies of laws, decisions or documents.',
  'العبرة بما طُلب من المكتب، لا بموضوع التشريع.': 'What counts is what the office was asked to do, not the subject of the legislation.',
  'لا يوجد مؤشر: لم تُحدَّد الإدارة المختصة': 'No target: no responsible department set', 'لا يوجد مؤشر بعد لهذه الإدارة': 'No target yet for this department',
  'نوع الطلب غير محدد، فاحتُسب مؤشر دراسة التشريعات': 'Request kind not set, so the legislation-study target is used', 'لا يوجد مؤشر بعد': 'No target yet',
  'طريق الورود': 'Received through', 'تاريخ الورود لأول مرة': 'First received', 'سبب النوع:': 'Why this type:', 'سبب الطابع:': 'Why this kind:', 'الفريق والسرية': 'Team and confidentiality',
  'تعديل الفريق': 'Edit team', 'لم يُسند بعد': 'Not assigned yet', 'غير سري': 'Not confidential', 'سري': 'Confidential', '· يظهر لكل من يدخل هذه اللوحة': '· visible to everyone who opens this dashboard',
  'المشاريع السرية لا تظهر في هذه اللوحة. يُضاف الأعضاء تلقائياً من البريد: من تُسند إليه المهمة أو يعمل عليها في سلسلة الرسائل، ومن أرسل الرسالة أو استلمها أو ذُكر اسمه فيها، وإلا فرئيس الإدارة المختصة.':
    'Confidential projects are not shown on this dashboard. Members are added from the emails: whoever is given or works on the task in the chain, and whoever sent, received or is named in an email; otherwise the head of the responsible department.',
  'الجولات': 'Rounds', 'الجولة': 'Round', 'الورود': 'Received', 'الرد': 'Reply', 'مدة الرد': 'Response time', 'المؤشر': 'Target', 'بلا مؤشر (لا إدارة)': 'No target (no department)',
  'سجل الإجراءات': 'Activity log', 'الوكيل': 'Agent', 'مستخدم': 'User', 'لا توجد مرفقات في رسائل هذا المشروع': 'No attachments in this project\'s emails',
  'مثال: أكدت الإدارة الإنجاز هاتفياً': 'Example: the department confirmed completion by phone', 'تعديل بيانات المشروع': 'Edit project details', 'الموضوع': 'Subject',
  'سبب التعديل (اختياري)': 'Reason for the change (optional)',
  'يُحفظ ما تغيّر فقط، ويُسجَّل في سجل الإجراءات باسمك مع القيمة السابقة. رقم المرجع لا يتغير بتغيير النوع. تغيير الإدارة أو الطابع يغيّر مؤشر مدة الرد، وتغيير تاريخ الورود يغيّر بداية الجولة الأولى.':
    'Only what changed is saved, and it is logged under your name with the previous value. The reference does not change when the type changes. Changing the department or kind changes the response-time target; changing the date received moves the start of the first round.',
  'حفظ التعديلات': 'Save changes', 'اختر من القائمة': 'Pick from the list', 'اختر السبب…': 'Pick a reason…', 'PNG أو JPG حتى 5 ميغابايت': 'PNG or JPG, up to 5 MB', 'مثال: النوع الصحيح قرار مجلس تنفيذي حسب كتاب الجهة': 'Example: the correct type is an Executive Council decision, per the entity\'s letter',
  'تعديل فريق المشروع': 'Edit project team', 'العضو': 'Member', 'في الفريق': 'On the team', 'رئيس الفريق': 'Team lead', 'بلا رئيس': 'No lead',
  'إلغاء التحديد يزيل العضو من الفريق. رئيس الفريق يُضاف تلقائياً. يُسجَّل التغيير في سجل الإجراءات.': 'Clearing a box removes the member from the team. The team lead is added automatically. The change is logged in the activity log.',
  'حفظ الفريق': 'Save team', 'المسؤول': 'Lead', 'من يعمل على ماذا': 'Who works on what', '· من واقع الرسائل': '· from the emails', 'لم تُذكر المهمة': 'Task not stated',
  'ليس في قائمة الفريق': 'Not on the team list', 'إضافته': 'Add', 'المرفقات': 'Attachments', 'الملفات': 'Files', 'الإنجاز:': 'Completion:',
  'يُسجَّل التغيير في سجل الإجراءات باسمك. الوكيل لا يضع «منجز» إلا بعد بريد من مكتب المدير العام أو العمليات القانونية إلى الجهة الطالبة أو خارج الشؤون القانونية يفيد إنجاز العمل، لا استيضاحاً.':
    'The change is logged under your name. The agent only sets «Completed» after an email from the DG office or Legal Operations to the requesting entity, or outside Legal Affairs, saying the work is done (not a clarification).',
  'تم حفظ التعديلات، وسُجّلت في سجل الإجراءات': 'Changes saved and logged in the activity log', 'لم يتغير شيء': 'Nothing changed', 'لم تتغير الحالة': 'The status did not change',
  'تم الحفظ': 'Saved', 'المشروع غير موجود': 'Project not found', 'خطأ غير معروف': 'Unknown error',
  'سيُقرأ الملف كاملاً في التشغيل التالي لقراءة البريد': 'The full file will be read on the next mailbox run', 'تم الاكتفاء بالصفحات الأولى': 'Kept the first pages only',
  'أُعيد الملف إلى انتظار قرارك': 'The file is waiting for your decision again', 'اقرأ الملف كاملاً': 'Read the whole file', 'الاكتفاء بالصفحات الأولى': 'Keep the first pages',
  'تراجع': 'Undo',
  // Review queue
  'رسائل لم يتأكد منها الوكيل بما يكفي، أو قد تخص مشاريع سرية': 'Emails the agent was not sure enough about, or that may be about confidential projects',
  'مشروع سري محتمل': 'Possibly confidential', 'تطابق غير مؤكد': 'Uncertain match', 'مشروع جديد محتمل': 'Possible new project', 'ثقة منخفضة': 'Low confidence',
  'تعذّرت القراءة': 'Could not be read', 'لم تُقرأ كاملة': 'Not read in full', 'لا توجد مرفقات': 'No attachments', 'فتح في Outlook ↗': 'Open in Outlook ↗',
  'الملفات محفوظة في Outlook فقط، ويفتح الرابط لمن لديه صلاحية على صندوق البريد.': 'The files are kept in Outlook only; the link opens for people with access to the mailbox.',
  'ما فهمه الوكيل': 'What the agent understood', 'الحقل': 'Field', 'القيمة المقترحة (قابلة للتعديل)': 'Suggested value (editable)', 'الثقة': 'Confidence', 'الطلب': 'Request',
  'مشروع جديد': 'New project', 'تحديث مشروع قائم': 'Update an existing project', 'غير متعلق': 'Not related', 'الطابع (نوع الطلب)': 'Kind (request type)', 'دون تغيير': 'No change',
  'الإجراء': 'Action', 'تاريخ الورود': 'Date received', 'تاريخ الرد': 'Reply date',
  'لم يُرسل النموذج ثقة لكل حقل في هذه الرسالة، فتظهر الثقة الإجمالية فقط.': 'The model did not send a confidence for each field in this email, so only the overall confidence is shown.',
  'مؤشرات النص:': 'Wording signals:', 'الجولات من سلسلة الرسائل:': 'Rounds from the email chain:', 'المشروع المقترح (لا يوجد تطابق)': 'Suggested project (no match)',
  'تغيير المشروع (عند التحديث)': 'Change the project (when updating)', '— اختر مشروعاً للتحديث —': '— Pick a project to update —',
  'مشروع سري (يُخفى من هذه اللوحة)': 'Confidential project (hidden from this dashboard)', 'قبول وتطبيق': 'Accept and apply', 'سبب الرفض (مطلوب للرفض)': 'Reason for rejecting (required to reject)',
  'مشروع خاطئ': 'Wrong project', 'نوع خاطئ': 'Wrong type', 'ليست رسالة مشروع': 'Not a project email', 'بيانات ناقصة': 'Missing data', 'رفض': 'Reject',
  'عدّل أي حقل قبل القبول، وسيُطبَّق ما تراه في النموذج.': 'Edit any field before accepting; what you see in the form is what is applied.', 'آخر الرسائل الواردة': 'Latest emails received',
  'الوقت': 'Time', 'النتيجة': 'Result', 'السبب': 'Reason', 'طُبّق': 'Applied', 'بانتظار المراجعة': 'Awaiting review', 'مرفوض': 'Rejected', 'تصفية حسب السبب': 'Filter by reason',
  'المشروع القائم': 'Existing project', 'تم القبول والتطبيق': 'Accepted and applied', 'تم رفض الرسالة': 'Email rejected', 'التراجع متاح لمدة 15 دقيقة': 'You can undo for 15 minutes',
  'أُعيدت الرسالة إلى قائمة المراجعة': 'The email is back in the review queue', 'أُظهرت تفاصيل الرسالة': 'Email details shown', 'لم يُحدَّد الإجراء': 'No action chosen',
  'اختر سبب الرفض ثم اضغط «رفض»': 'Pick a reason, then press «Reject»', 'لا توجد رسائل لهذا السبب': 'No emails for this reason', 'لا توجد رسائل بانتظار المراجعة': 'No emails awaiting review',
  'إظهار التفاصيل': 'Show details', 'من:': 'From:', 'إلى:': 'To:', 'نسخة:': 'Cc:', 'الرسالة': 'Email', 'نص الرسالة': 'Email text',
  // Team page
  'أعضاء الشؤون القانونية والتشريعات وصناديق بريدها المشتركة': 'Members of Legal Affairs and Legislation and its shared mailboxes', 'الأعضاء': 'Members',
  'صناديق البريد المشتركة': 'Shared mailboxes', '+ إضافة عضو': '+ Add member', 'الاسم': 'Name', 'الإدارة': 'Department', 'بلا إدارة': 'No department',
  'أسماء أخرى يُذكر بها في الرسائل (مفصولة بفاصلة)': 'Other names used in emails (comma-separated)', 'رئيس الإدارة': 'Head of department', 'إضافة': 'Add',
  'رؤساء الإدارات': 'Heads of department', 'يُسند إليهم المشروع الجديد من البريد عندما لا يكون أي عضو في الرسالة.': 'New projects from email go to them when no member is on the email.',
  'البريد': 'Email', 'مشاريع مفتوحة': 'Open projects', 'تعديل': 'Edit', 'نشط': 'Active', 'غير نشط': 'Inactive', 'حفظ': 'Save', 'لا أحد': 'Nobody',
  'يُضاف العضو إلى المشروع تلقائياً من البريد إذا كان مرسل الرسالة أو مستلمها أو في نسخة منها (حسب بريده)، أو ذُكر اسمه أو أحد أسمائه الأخرى في الموضوع أو النص. إن لم يكن أي عضو في الرسالة يُسند المشروع إلى رئيس الإدارة المختصة. لا يُزال أحد تلقائياً.':
    'A member is added to a project from email when they sent, received or were copied on the email (by address), or when their name or another of their names is in the subject or text. When no member is on the email, the project goes to the head of the responsible department. Nobody is removed automatically.',
  'أقسام فريق العمل': 'Team sections', 'مثال: المستشار أحمد، أحمد سالم': 'Example: Adviser Ahmed, Ahmed Salem', 'إضافة صندوق بريد': 'Add a mailbox',
  'أضف صناديق البريد المشتركة للشؤون القانونية والتشريعات. يُطبَّق على الرسائل التي تُقرأ من الآن.': 'Add the shared mailboxes of Legal Affairs and Legislation. Applies to emails read from now on.',
  'عنوان البريد': 'Email address', 'صندوق بريد إدارة': 'Department mailbox', 'العمليات القانونية': 'Legal Operations', 'مكتب المدير العام': 'DG office',
  'مطلوبة لصندوق بريد إدارة فقط': 'Required for a department mailbox only', 'أسماؤه في Outlook (مفصولة بفاصلة)': 'Its names in Outlook (comma-separated)',
  'إضافة صندوق البريد': 'Add mailbox', 'لماذا تُسجَّل؟': 'Why register them?',
  'الرسائل من هذه الصناديق وإليها تُحتسب من داخل الشؤون القانونية: يُعدّ المشروع «منجزاً» عندما يُرسل أحدها النتيجة إلى الجهة، ولا تُحتسب المراسلات بينها. لا تُضاف إلى فريق العمل ولا تظهر فيمن يعمل على المشروع.':
    'Emails from and to these mailboxes count as inside Legal Affairs: a project is «Completed» when one of them sends the result to the entity, and emails between them do not count. They are not added to the team and never show as working on a project.',
  'صندوق العمليات القانونية الذي تصل إليه الطلبات وتُرسل منه الردود.': 'The Legal Operations mailbox that receives requests and sends replies.',
  'صندوق مشترك لفريق إدارة، مثل إدارة التشريعات المحلية أو الاتحادية.': 'A shared mailbox of a department team, such as Local or Federal Legislation.',
  'صندوق مكتب المدير العام.': 'The DG office mailbox.', 'العنوان': 'Address', 'اختر الإدارة': 'Pick the department', 'مفعّل': 'On', 'موقوف ': 'Off',
  'مثال: Legislations Department، إدارة التشريعات': 'Example: Legislations Department, إدارة التشريعات', 'تعديل صندوق البريد': 'Edit mailbox',
  'إيقاف الصندوق يعني أن رسائله لن تُحتسب من داخل الشؤون القانونية من الآن. لا يُحذف، ويمكن تفعيله مرة أخرى.': 'Switching a mailbox off means its emails no longer count as inside Legal Affairs from now on. It is not deleted and can be switched on again.',
  'إيقاف الصندوق': 'Switch off', 'تفعيل الصندوق': 'Switch on', 'حُفظ صندوق البريد. يُطبَّق على الرسائل التي تُقرأ من الآن.': 'Mailbox saved. It applies to emails read from now on.',
  'أُوقف صندوق البريد. يمكن تفعيله مرة أخرى في أي وقت.': 'Mailbox switched off. You can switch it on again at any time.',
  'فُعّل صندوق البريد، وتُحتسب رسائله من داخل الشؤون القانونية من الآن.': 'Mailbox switched on; its emails count as inside Legal Affairs from now on.',
  'نوع الصندوق': 'Mailbox kind', 'الإدارة (لصندوق الإدارة)': 'Department (for a department mailbox)',
  // Feedback
  'تُحفظ في صفحة «متابعة الملاحظات»، وفيها تتابع حالتها والرد عليها': 'Saved on the «Feedback tracking» page, where you follow its status and the reply',
  'الصفحة': 'Page', '(تُسجَّل تلقائياً)': '(recorded automatically)', 'مشكلة': 'Problem', 'اقتراح': 'Suggestion', 'الأولوية': 'Priority', 'عالي': 'High', 'متوسط': 'Medium',
  'منخفض': 'Low', 'ما الذي حدث أو ما اقتراحك؟': 'What happened, or what do you suggest?', 'مثال: ضغطت «تطبيق» ولم تتغير القائمة': 'Example: I pressed «Apply» and the list did not change',
  'تُرسل «مشكلة» أيضاً إلى مكتب خدمة تقنية المعلومات (ITSD) بالبريد، مع لقطة الشاشة.': 'A «Problem» is also emailed to the IT service desk (ITSD), with the screenshot.',
  'يُرسل «اقتراح» أيضاً إلى مكتب خدمة تقنية المعلومات (ITSD) بالبريد، مع لقطة الشاشة.': 'A «Suggestion» is also emailed to the IT service desk (ITSD), with the screenshot.',
  'تُرسل الملاحظة أيضاً إلى مكتب خدمة تقنية المعلومات (ITSD) بالبريد، مع لقطة الشاشة.': 'The feedback is also emailed to the IT service desk (ITSD), with the screenshot.',
  'بند من قائمة الاختبار (اختياري)': 'Item of the test checklist (optional)', '— بلا بند —': '— No item —', 'لقطة شاشة (اختيارية)': 'Screenshot (optional)',
  'اسحب الصورة هنا أو الصقها (Ctrl+V)، أو': 'Drag the image here or paste it (Ctrl+V), or', 'اختر ملفاً': 'choose a file', 'إزالة': 'Remove', 'إرسال الملاحظة': 'Send feedback',
  'إلغاء': 'Cancel', 'إغلاق': 'Close', 'معاينة لقطة الشاشة': 'Screenshot preview', 'لوحة المتابعة ومؤشرات الأداء': 'Dashboard and KPIs',
  'قائمة المشاريع وصفحة المشروع': 'Projects list and project page', 'المساعد الذكي (المحادثة)': 'Assistant (chat)', 'الجوال': 'Mobile', 'قائمة المشاريع': 'Projects list',
  'صفحة المشروع': 'Project page', 'الملف ليس صورة PNG أو JPG': 'The file is not a PNG or JPG image', 'الصورة أكبر من 5 ميغابايت': 'The image is larger than 5 MB',
  'تعذّرت قراءة الصورة': 'The image could not be read', 'لقطة شاشة': 'Screenshot', 'جارٍ الإرسال…': 'Sending…', 'تنزيل Excel': 'Download Excel', 'جديدة': 'New',
  'وصلت ولم يبدأ أحد العمل عليها': 'Received; nobody has started on it', 'قيد المعالجة': 'In progress', 'يعمل الفريق عليها الآن': 'The team is working on it now',
  'عولجت': 'Resolved', 'تبقى في القائمة تحت «عولجت»': 'Stays in the list under «Resolved»', 'عالية الأولوية ولم تُعالج': 'High priority, not resolved', 'تُعالج أولاً': 'Handle first',
  'لا شيء عاجل': 'Nothing urgent', 'كيف تتغير حالة الملاحظة؟': 'How does the status change?', 'انتهى العمل عليها، ويرى المرسل الحالة والرد': 'Work is done; the sender sees the status and the reply',
  'اضغط زر الخطوة التالية في السطر («بدء المعالجة» ثم «تمّت المعالجة»)، أو افتح الملاحظة لاختيار الحالة وكتابة رد للمرسل. يمكن إعادة فتح ما عولج.':
    'Press the next-step button on the row («Start» and then «Mark resolved»), or open the item to pick the status and write a reply to the sender. Resolved items can be reopened.',
  'ملاحظاتي': 'Mine', 'الملاحظة': 'Feedback', 'المرسل': 'Sender', 'بدء المعالجة': 'Start', 'فتح والرد': 'Open and reply', 'تمّت المعالجة': 'Mark resolved', 'إعادة فتح': 'Reopen',
  'الإجراء ': 'Action', 'لم تُرسل إلى ITSD': 'Not sent to ITSD', 'أُرسلت إلى ITSD': 'Sent to ITSD', 'رد الفريق:': 'Team reply:',
  'تُحفظ الملاحظات في قاعدة بيانات المتتبع مع اسم المرسل والصفحة ووقت الإرسال. «تنزيل Excel» يعطي أعمدة ورقة «ملاحظات عامة» نفسها، ومعها الحالة والرد. تقييم إجابات المساعد (👍/👎) يبقى في المحادثات.':
    'Feedback is stored in the tracker database with the sender, page and time. «Download Excel» gives the same columns as the «General feedback» sheet, plus status and reply. Ratings of the assistant\'s answers (👍/👎) stay in Conversations.',
  'كيف تتغير الحالة': 'How the status changes', 'تصفية حسب الحالة': 'Filter by status', 'رد على المرسل (اختياري، يظهر له مع الملاحظة)': 'Reply to the sender (optional, shown with the feedback)',
  'مثال: أُصلح في تحديث اليوم، جرّبه مرة أخرى': 'Example: fixed in today\'s update, please try again', 'مكتب خدمة تقنية المعلومات (ITSD)': 'IT service desk (ITSD)',
  'إعادة الإرسال': 'Send again', 'إرسال إلى ITSD': 'Send to ITSD', 'لم تُرسل إليه': 'Not sent to it', 'بند الاختبار': 'Test item', 'لقطة الشاشة': 'Screenshot', 'تنزيل الصورة': 'Download image',
  'الإرسال إلى ITSD غير مفعّل: أضف عنوانه في «Login settings» (itsdEmail)': 'Sending to ITSD is off: add its address in «Login settings» (itsdEmail)',
  'لا توجد ملاحظات بهذه الحالة': 'No feedback with this status', 'لا توجد ملاحظات بعد. أرسل أول ملاحظة من زر «إرسال ملاحظة»، من أي صفحة.': 'No feedback yet. Send the first one with «Send feedback», from any page.',
  'اكتب الملاحظة': 'Write your feedback', 'اختر نوع الملاحظة: مشكلة أو اقتراح': 'Pick the type: problem or suggestion', 'اختر الأولوية': 'Pick the priority', 'اختر حالة الملاحظة': 'Pick a status',
  'الملاحظة غير موجودة': 'Feedback item not found', 'لقطة الشاشة يجب أن تكون صورة PNG أو JPG': 'The screenshot must be a PNG or JPG image',
  'تعذّرت قراءة لقطة الشاشة، أرفقها مرة أخرى': 'The screenshot could not be read; attach it again', 'لقطة الشاشة أكبر من 5 ميغابايت': 'The screenshot is larger than 5 MB',
  'لم يُضبط عنوان بريد ITSD (itsdEmail في «Login settings»)': 'No ITSD address is set (itsdEmail in «Login settings»)',
  'الأعضاء ': 'Members', 'تصفية': 'Filter', 'متابعة': 'Tracking',
  'لا توجد بيانات': 'No data', 'لا يوجد': 'None', 'نعم': 'Yes', 'لا': 'No', 'حذف': 'Delete',
};
// Fragments with numbers, dates or data in them. Each function gets the regex match; tr() translates any part again.
const I18N_QM = '(رسالة واحدة|رسالتين|\\d+ رسائل|\\d+ رسالة)';
const i18nQm = (x) => (x === 'رسالة واحدة' ? 1 : x === 'رسالتين' ? 2 : Number(x.match(/\d+/)[0]));
const I18N_PATTERNS = [
  // Agent quality page. QM is the Arabic count of emails after «من» (رسالة واحدة / رسالتين / 6 رسائل / 12 رسالة).
  [new RegExp(`^(\\d+) من ${I18N_QM} عن مشاريع طُبّقت دون مراجعة$`), (m, a, n) => `${a} of ${i18nQm(n)} project emails applied without review`],
  [new RegExp(`^قيم لم يغيّرها المراجع، من ${I18N_QM} رُوجعت$`), (m, n) => `Values the reviewer did not change, of ${i18nQm(n)} reviewed emails`],
  [new RegExp(`^نوع المشروع الصحيح، من ${I18N_QM}$`), (m, n) => `Correct project type, of ${i18nQm(n)} emails`],
  [new RegExp(`^ربط الرسالة بالمشروع الصحيح، من ${I18N_QM}$`), (m, n) => `Email matched to the right project, of ${i18nQm(n)} emails`],
  [new RegExp(`^${I18N_QM}$`), (m, n) => `${i18nQm(n)} email${i18nQm(n) === 1 ? '' : 's'}`],
  [/^آخر (\d+) أيام$/, (m, n) => `Last ${n} days`], [/^(\d+) بانتظار المراجعة$/, (m, n) => `${n} awaiting review`], [/^المستهدف (\d+)%$/, (m, n) => `Target ${n}%`],
  [/^([\d.]+) س$/, (m, n) => `${n} h`], [/^([↑↓]) ([\d.]+) (نقطة|رسالة|س) عن الفترة السابقة$/, (m, a, n, u) => `${a} ${n} ${u === 'نقطة' ? 'points' : u === 'س' ? 'h' : 'emails'} from the previous period`],
  [/^(\d+) من (\d+)$/, (m, a, b) => `${a} of ${b}`], [/^من (\d+)$/, (m, n) => `of ${n}`], [/^على (\d+) (?:مشروع|مشاريع)$/, (m, n) => `on ${n} project${n === '1' ? '' : 's'}`],
  [/^أُعيدت قراءة (\d+)$/, (m, n) => `${n} read again`], [/^(\d+) بانتظار قرارك$/, (m, n) => `${n} awaiting your choice`],
  [/^سير عمل n8n ونموذج (.+)$/, (m, x) => `n8n workflow and model ${x}`],
  [/^الحقول المعدّلة بعد الحفظ: (.+)$/, (m, x) => `Fields edited after saving: ${x.split('، ').map((p) => p.replace(/^(.+) \((\d+)\)$/, (q, a, n) => `${tr(a)} (${n})`)).join(', ')}`],
  [/^(.+): (\d+)% والمستهدف (\d+)%$/, (m, a, b, c) => `${tr(a)}: ${b}%, target ${c}%`], [/^(.+): (\d+)% من (\d+)$/, (m, a, b, c) => `${tr(a)}: ${b}% of ${c}`],
  [/^[^،]+: \d+(?:، [^،]+: \d+)+$/, (m) => m.split('، ').map((p) => { const [, a, n] = p.match(/^(.+): (\d+)$/); return `${tr(a)}: ${n}`; }).join(', ')],
  [/^دقة الحقول أسبوعياً: (.+)؛ المستهدف 90%$/, (m, x) => `Field accuracy by week: ${x.replace(/أسبوع /g, 'week of ').replace(/، /g, ', ')}; target 90%`],
  [/^لا توجد مراجعات في آخر 8 أسابيع$/, () => 'No reviews in the last 8 weeks'],
  [/^آخر (\d+) يوماً$/, (m, n) => `Last ${n} days`], [/^في آخر (\d+) يوماً$/, (m, n) => `In the last ${n} days`], [/^صدر في آخر (\d+) يوماً$/, (m, n) => `Issued in the last ${n} days`],
  [/^ضمن المؤشر في آخر (\d+) يوماً:$/, (m, n) => `Within target in the last ${n} days:`], [/^منذ ورود الجولة في (.+)$/, (m, d) => `Since the round was received on ${d}`], [/^منذ (\d+ \S+(?: \d{4})?)$/, (m, d) => (/يوم/.test(d) ? null : `Since ${d}`)],
  [/^الجولة (\d+)$/, (m, n) => `Round ${n}`], [/^(\d+) مفعّل$/, (m, n) => `${n} on`], [/في الرسالة أو المرفقات/, (m) => null],
  [/^(\d+) (?:رسائل|رسالة|رسالتان) بانتظار المراجعة ·?$/, (m, n) => `${n} email${n === '1' ? '' : 's'} awaiting review ·`],
  [/^في (\d+) (?:أنواع|نوعاً|نوع|نوعين)$/, (m, n) => `In ${n} type${n === '1' ? '' : 's'}`],
  [/^الجولة (\d+): (\d+) (?:يوم عمل|أيام عمل|يوما عمل)(?: \(رُدّ عليها\))?$/, (m, r, n) => `Round ${r}: ${n} working day${n === '1' ? '' : 's'}${/رُدّ/.test(m) ? ' (answered)' : ''}`],
  [/^\((\d+) من (\d+) رداً?\)$/, (m, a, b) => `(${a} of ${b} replies)`],
  [/^لا يوجد مؤشر بعد: (.+)$/, (m, x) => `No target yet: ${tr(x)}`],
  [/^(.+) \((\d+)\)$/, (m, x, n) => (I18N_AR.test(x) && I18N_EXACT[x] ? `${I18N_EXACT[x]} (${n})` : null)],
  [/^(\d+) (?:مشاريع|مشروعاً|مشروع|مشروعان) مفتوحة? بلا إدارة مختصة، فلا مؤشر لها$/, (m, n) => `${n} open project${n === '1' ? '' : 's'} with no responsible department, so no target`],
  [/^·? ?متوسط (\d+) (?:يوماً|يوم|أيام)$/, (m, n) => `· average ${n} days`], [/^·? ?(\d+) (?:يوماً|يوم|أيام)$/, (m, n) => `${/^·/.test(m) ? '· ' : ''}${n} days`],
  [/^(\d+) (?:يوماً|يوم|أيام)$/, (m, n) => `${n} day${n === '1' ? '' : 's'}`], [/^(\d+) (?:يوم عمل|أيام عمل)$/, (m, n) => `${n} working day${n === '1' ? '' : 's'}`],
  [/^أقل من (\d+) يوماً(?:: (\d+))?$/, (m, a, b) => `Under ${a} days${b ? `: ${b}` : ''}`], [/^(\d+) إلى (\d+)(?:: (\d+))?$/, (m, a, b, c) => `${a} to ${b}${c ? `: ${c}` : ''}`],
  [/^أكثر من (\d+)(?:: (\d+))?$/, (m, a, b) => `Over ${a}${b ? `: ${b}` : ''}`], [/^(\d+)، عدد المشاريع$/, (m, n) => `${n}, number of projects`],
  [/^(.+) · (لدى|مع|وارد|منجز)(.*): (\d+)$/, (m, a, w, rest, n) => `${tr(a)} · ${tr(w + rest)}: ${n}`],
  [/^(.+): (\d+)$/, (m, a, n) => (I18N_EXACT[a] ? `${I18N_EXACT[a]}: ${n}` : null)],
  [/^العبرة بما طُلب من المكتب، لا بموضوع التشريع\. مؤشر مدة الرد حسب الإدارة ونوع الطلب: .*$/, () => 'What counts is what the office was asked to do, not the subject. Response-time targets depend on the department and request kind: Local Legislation Department: legislation study 20 working days; requests for legislative opinions or for laws or documents 5 working days. Other departments: no target yet.'],
  [/^يظهر عدد أيام الجولة الحالية بالأحمر فقط عند تجاوز مؤشر مدة الرد.*$/, () => 'The current round\'s days show in red only when it is past the response-time target (Local Legislation Department: 20 working days for a legislation study and 5 days for requests for legislative opinions or for laws or documents; other departments have no target yet). Days waiting are calendar days since the current round was received; round length is in working days, excluding Saturdays, Sundays and public holidays.'],
  [/^كل المشاريع غير السرية · (\d+) مشروعاً? معروضاً? من (\d+) · اضغط على أي مشروع لفتح صفحته$/, (m, a, b) => `All non-confidential projects · ${a} shown of ${b} · Click a project to open its page`],
  [/^حالة المشاريع القانونية · آخر تحديث (.+) · المشاريع السرية غير معروضة$/, (m, d) => `Legal projects status · Last updated ${d} · Confidential projects are not shown`],
  [/^(?:للاطلاع دون تعديل · )?من بيانات اللوحة حتى (.+) · المشاريع السرية غير مشمولة$/, (m, d) => `${/للاطلاع/.test(m) ? 'Read only · ' : ''}From the dashboard data as of ${d} · Confidential projects are not included`],
  [/^ما حالة ([^؟]+)؟$/, (m, r) => `What is the status of ${r}?`], [/^مثال: ما حالة ([^؟]+)؟$/, (m, r) => `Example: what is the status of ${r}?`],
  [/^بحث: (.+)$/, (m, x) => `Search: ${x}`], [/^النوع: (.+)$/, (m, x) => `Type: ${tr(x)}`], [/^الإدارة: (.+)$/, (m, x) => `Department: ${tr(x)}`], [/^لدى: (.+)$/, (m, x) => `With: ${tr(x)}`],
  [/^الجهة: (.+)$/, (m, x) => `Entity: ${x}`], [/^المستشار: (.+)$/, (m, x) => `Adviser: ${x}`], [/^الحالة: (.+)$/, (m, x) => `Status: ${tr(x)}`],
  [/^تصفية: (.+)$/, (m, x) => `Filters: ${x.split('، ').map(tr).join(', ')}`],
  [/^منذ ورود الجولة في (.+)$/, (m, d) => `Since the round was received on ${d}`], [/^رُدّ عليها خلال (\d+) (?:يوم عمل|أيام عمل)$/, (m, n) => `Answered within ${n} working days`],
  [/^عمر المشروع (\d+) (?:يوماً|يوم|أيام)$/, (m, n) => `Project age ${n} days`], [/^من رسائل المشروع · (\d+) (?:ملفات|ملف|ملفان)$/, (m, n) => `From the project's emails · ${n} file${n === '1' ? '' : 's'}`],
  [/^(.+) · راجعه المساعد الذكي$/, (m, d) => `${d} · checked by the assistant`], [/^(.+) · (مستخدم|الوكيل)$/, (m, d, w) => `${d} · ${tr(w)}`],
  [/^تغيير الحالة، الحالة الآن (.+)$/, (m, s) => `Change the status; it is now ${tr(s)}`], [/^آخر إجراء: (.+)$/, (m, x) => `Latest action: ${x}`],
  [/^(.+) في الفريق$/, (m, n) => `${n} on the team`], [/^(.+) رئيس الفريق$/, (m, n) => `${n} as team lead`],
  [/^(.+) · لوحة متابعة المشاريع التشريعية$/, (m, t) => `${tr(t)} · Legislative Projects Dashboard`],
  [/^رسائل لم يتأكد منها الوكيل بما يكفي، أو قد تخص مشاريع سرية · (\d+) بانتظار المراجعة$/, (m, n) => `Emails the agent was not sure enough about, or that may be about confidential projects · ${n} awaiting review`],
  [/^منذ (\d+) (?:يوماً|يوم|أيام)$/, (m, n) => `${n} days ago`], [/^من: (.+)$/, (m, x) => `From: ${x}`],
  [/^سلسلة من (\d+) (?:رسائل|رسالة|رسالتين)، الأقدم أولاً، وقُرئت كلها\.$/, (m, n) => `A chain of ${n} emails, oldest first, all read.`],
  [/^سبب الانتظار: (.+)$/, (m, x) => `Why it is waiting: ${trSignals(x)}`], [/^(.+ · )?ثقة إجمالية$/, (m, x) => `${x || ''}overall confidence`],
  [/^تعليل النموذج: (.+)$/, (m, x) => `Model's reasoning: ${x}`], [/^إنشاء مشروع جديد: (.+)$/, (m, x) => `Create a new project: ${x}`],
  [/^الجولة (\d+): ورد ([^·،]+)، (?:بانتظار الرد|رُدّ ([^·]+))$/, (m, r, a, b) => `Round ${r}: received ${a}, ${b ? `answered ${b}` : 'awaiting reply'}`],
  [/^طُبّق (\d+) · بانتظار المراجعة (\d+) · غير متعلق (\d+) · مرفوض (\d+) · تعذّرت القراءة (\d+)$/, (m, a, b, c, d, e) => `Applied ${a} · Awaiting review ${b} · Not related ${c} · Rejected ${d} · Could not be read ${e}`],
  [/^(.+) · (\d+) (?:مرفق|مرفقات|مرفقان) ·$/, (m, x, n) => `${x} · ${n} attachment${n === '1' ? '' : 's'} ·`],
  [/^صدر بريد إلى (.+) بتاريخ (.+) لكنه لا يفيد الإنجاز \(استيضاح أو رد مرحلي\)، فلا يُعدّ منجزاً$/, (m, x, d) => `An email went to ${x} on ${d}, but it does not say the work is done (a clarification or interim reply), so it does not count as completed`],
  [/^أسئلتك للمساعد الذكي وإجاباته، محفوظة (\d+) يوماً من آخر رسالة$/, (m, n) => `Your questions to the assistant and its answers, kept ${n} days after the last message`],
  [/^تُحفظ المحادثات (\d+) يوماً من آخر رسالة، وتُسمّى تلقائياً من موضوعها\.$/, (m, n) => `Conversations are kept ${n} days after the last message and are named from their topic automatically.`],
  [/^(\d+) (?:سؤال|سؤالان|أسئلة|سؤالاً) · (.+)$/, (m, n, d) => `${n} question${n === '1' ? '' : 's'} · ${d}`], [/^حذف «(.+)»$/, (m, t) => `Delete «${t}»`],
  [/^تُحذف بعد (\d+) (?:يوم|أيام)$/, (m, n) => `Deleted in ${n} day${n === '1' ? '' : 's'}`],
  [/^كل ما أُرسل من زر «إرسال ملاحظة» في أي صفحة، وحالته والرد عليه · (\d+) (?:ملاحظة|ملاحظتان|ملاحظات)$/, (m, n) => `Everything sent with «Send feedback» from any page, with its status and reply · ${n} item${n === '1' ? '' : 's'}`],
  [/^(مشكلة|اقتراح) · #(\d+)(.*)$/, (m, k, id, rest) => `${tr(k)} · #${id}${rest.replace(/ · 📎 لقطة شاشة/, ' · 📎 screenshot').replace(/ · البند (\d+)/, ' · item $1')}`],
  [/^(بدء المعالجة|تمّت المعالجة|إعادة فتح): الملاحظة #(\d+)$/, (m, a, id) => `${tr(a)}: feedback #${id}`], [/^ملاحظة #(\d+)$/, (m, id) => `Feedback #${id}`],
  [/^لقطة الشاشة المرفقة بالملاحظة #(\d+)$/, (m, id) => `Screenshot attached to feedback #${id}`], [/^آخر تحديث: (.+)$/, (m, x) => `Last updated: ${x}`],
  [/^إلى (.+) · (.+)$/, (m, a, d) => `To ${a} · ${d}`], [/^(.+) ↗$/, (m, x) => `${tr(x)} ↗`],
  [/^(\d+) · (.+)$/, (m, n, x) => (I18N_CHECKS[x] ? `${n} · ${I18N_CHECKS[x]}` : null)],
  [/^أُرسلت ملاحظتك \(#(\d+)\)(، وأُبلغ بها مكتب خدمة تقنية المعلومات \(ITSD\))?، شكراً لك\. تتابع حالتها في$/, (m, id, it) => `Your feedback (#${id}) was sent${it ? ' and the IT service desk (ITSD) was told' : ''}. Thank you. Follow its status in`],
  [/^حُفظت الملاحظة #(\d+)(?:، وحالتها الآن «(.+)»)?$/, (m, id, s) => `Feedback #${id} saved${s ? `; its status is now «${tr(s)}»` : ''}`],
  [/^أُرسلت الملاحظة #(\d+) إلى ITSD \((.*)\)$/, (m, id, to) => `Feedback #${id} was sent to ITSD (${to})`],
  [/^لم تُرسل الملاحظة #(\d+) إلى ITSD: (.+)\. الملاحظة محفوظة، ويمكن إعادة الإرسال من$/, (m, id, e) => `Feedback #${id} was not sent to ITSD: ${tr(e)}. The feedback is saved, and you can send it again from`],
  [/^لم تُرسل: (.+)$/, (m, e) => `Not sent: ${tr(e.replace(/\. أرفق لقطة الشاشة مرة أخرى$/, ''))}${/أرفق لقطة/.test(e) ? '. Attach the screenshot again' : ''}`],
  [/^لم يُحفظ: (.+)$/, (m, e) => `Not saved: ${tr(e)}`], [/^لم يُطبّق: (.+)$/, (m, e) => `Not applied: ${tr(e)}`], [/^تم القبول والتطبيق: (.+)$/, (m, r) => `Accepted and applied: ${r}`],
  [/^تم تغيير الحالة إلى «(.+)»$/, (m, s) => `Status changed to «${tr(s)}»`], [/^الملاحظة #(\d+) غير موجودة$/, (m, id) => `Feedback #${id} not found`],
  [/^(.+)، (.+)$/, (m, a, b) => (I18N_EXACT[a] && I18N_EXACT[b] ? `${I18N_EXACT[a]}, ${I18N_EXACT[b]}` : null)],
];
// The user-testing checklist items (feedback form).
const I18N_CHECKS = {
  'تظهر الأرقام الرئيسية في الصفحة الرئيسية بشكل صحيح وواضح': 'The main figures on the home page are correct and clear', 'مؤشرات الأداء تظهر لكل إدارة على حدة': 'KPIs show for each department separately',
  'مستهدف التشريعات المحلية: تشريعي = 20 يوم عمل، غير تشريعي = 5 أيام عمل': 'Local legislation target: legislative = 20 working days, non-legislative = 5 working days',
  'يظهر «متوسط» أيام الإنجاز بشكل صحيح': 'The average days to complete shows correctly', 'حالة الانتظار «لدى الشؤون القانونية والتشريعات» تُفصَّل حسب القطاع والإدارة': 'Waiting «With Legal Affairs and Legislation» is broken down by sector and department',
  'البحث والتصفية في قائمة المشاريع يعملان': 'Search and filters on the projects list work', 'التواريخ مأخوذة بشكل صحيح من سلسلة البريد': 'Dates are taken correctly from the email chain',
  'الجولات (المراسلات المتتابعة) تظهر بالترتيب الصحيح': 'Rounds (successive emails) show in the right order', 'نوع الطلب (تشريعي / غير تشريعي) صحيح ويظهر سبب التصنيف': 'The request kind (legislative / non-legislative) is right and shows its reason',
  'شرح الفرق بين تشريعي وغير تشريعي واضح في الصفحة': 'The difference between legislative and non-legislative is explained clearly', 'قاعدة «منجز» تُطبَّق بشكل صحيح': 'The «Completed» rule is applied correctly',
  'تغيير حالة المشروع يعمل ويُسجَّل في سجل التغييرات': 'Changing a project\'s status works and is logged', 'تعديل بيانات المشروع يعمل ويُحفظ بشكل صحيح': 'Editing project details works and saves correctly',
  'المشاريع التي تحتاج مراجعة تظهر في القائمة': 'Projects that need review show in the queue', 'درجة الثقة تظهر لكل حقل': 'Confidence shows for each field',
  'اعتماد البيانات أو تصحيحها من صفحة المراجعة يعمل': 'Approving or correcting data from the review page works', 'المرفقات تظهر بعناوين واضحة ودون تكرار': 'Attachments show with clear titles and no duplicates',
  'محتوى المرفقات مقروء ومستخدم في بيانات المشروع': 'Attachment content is read and used in the project data', 'خيار التعامل مع ملفات PDF الطويلة يظهر ويعمل': 'The choice for long PDF files shows and works',
  'تظهر رسالة تنبيه عندما لا يُقرأ المرفق بالكامل': 'An alert shows when an attachment is not read in full', 'إعادة المحاولة التلقائية للرسائل التي تعذّرت قراءتها تعمل': 'Automatic retry of emails that could not be read works',
  'صفحة «من يعمل على ماذا» تُظهر الأشخاص ومشاريعهم بشكل صحيح': '«Who works on what» shows people and their projects correctly', 'ربط أعضاء الفريق بالمشاريع الحالية يعمل': 'Linking team members to existing projects works',
  'تبويب صناديق البريد المشتركة: الإضافة والتعديل من اللوحة يعملان': 'Shared mailboxes tab: adding and editing from the dashboard work', 'توسيع نافذة المحادثة يعمل': 'Expanding the chat window works',
  'صفحة المحادثة الكاملة تعمل': 'The full chat page works', 'سجل المحادثات السابقة محفوظ ويظهر بأسماء واضحة': 'Past conversations are saved and show with clear names',
  'زر إعادة المحاولة يعمل عند فشل الرد': 'The «Try again» button works when an answer fails', 'الأسئلة المقترحة مفيدة وتعمل': 'Suggested questions are useful and work',
  'تقييم الرد (👍 / 👎) يعمل': 'Rating an answer (👍 / 👎) works', 'إجابات المساعد صحيحة ومفيدة': 'The assistant\'s answers are correct and useful',
  'اللوحة تظهر بشكل جيد على الجوال': 'The dashboard looks right on mobile', 'صفحة المشروع والمحادثة سهلة الاستخدام على الجوال': 'The project page and chat are easy to use on mobile',
};
// «مؤشرات النص» lines: «phrase» في الرسالة أو المرفقات → "phrase" in the email or attachments; the phrases stay in Arabic (they are what the email says).
function trSignals(x) {
  return x.replace(/، /g, ', ').replace(/في الرسالة أو المرفقات/g, 'in the email or attachments').replace(/في الموضوع/g, 'in the subject').replace(/في الترويسة/g, 'in the letterhead')
    .replace(/^الطابع المقترح يخالف مؤشرات النص \((.+?)\)/, (m, k) => `the suggested kind does not match the wording (${tr(k)})`)
    .replace(/^النوع المقترح يخالف مؤشرات النص \((.+?)\)/, (m, k) => `the suggested type does not match the wording (${tr(k)})`)
    .replace(/(^|· )([^:«·]+):/g, (m, a, k) => `${a}${I18N_EXACT[k.trim()] ? I18N_EXACT[k.trim()] : k}:`);
}
const I18N_DATE = new RegExp(`(\\d{1,2}) (${I18N_MONTHS.join('|')})(?: (\\d{4}))?(?:، (\\d{1,2}:\\d{2}))?`, 'g');
const trDates = (t) => t.replace(I18N_DATE, (m, d, mo, y, hm) => `${d} ${I18N_MON[I18N_MONTHS.indexOf(mo)]}${y ? ` ${y}` : ''}${hm ? `, ${hm}` : ''}`);
/** Translates one piece of page text (a text node or an attribute). Unknown text (data from the emails) is returned as it is. */
function tr(s) {
  if (!I18N_AR.test(s)) return s;
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
  const t = s.trim();
  return lead + trCore(t) + trail;
}
function trCore(t) {
  if (I18N_EXACT[t] !== undefined) return I18N_EXACT[t];
  if (I18N_CHECKS[t]) return I18N_CHECKS[t];
  if (/في الرسالة أو المرفقات|في الموضوع|في الترويسة/.test(t) && !/^سبب الانتظار/.test(t)) return t.split(' · ').map(trSignals).join(' · ');
  const mi = I18N_MONTHS.indexOf(t); if (mi >= 0) return I18N_MONTH_FULL[mi];
  for (const [re, f] of I18N_PATTERNS) { const m = t.match(re); if (m) { const r = f(...m); if (r != null) return trDates(r); } }
  // Month name with a count (chart labels): «يناير · وارد: 3».
  const d = trDates(t); if (d !== t && !I18N_AR.test(d)) return d;
  if (t.includes(' · ')) { const parts = t.split(' · '); const out = parts.map(trCore); if (out.some((x, i) => x !== parts[i])) return out.join(' · '); }
  let m;
  if ((m = t.match(/^([·‹+(\s]+)(.+)$/)) && I18N_AR.test(m[2])) { const r = trCore(m[2]); if (r !== m[2]) return m[1] + r; }
  if ((m = t.match(/^(.+?)(\s*[·:؟?)↗←↕]+)$/)) && I18N_AR.test(m[1])) { const r = trCore(m[1]); if (r !== m[1]) return r + m[2].replace('←', '→').replace('؟', '?'); }
  // Data (what people and emails wrote) stays as written, dates in it included.
  return t;
}
const i18nDec = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const i18nEnc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/ /g, '&nbsp;');
// Messages inside the page's scripts: Arabic text in string literals, between any HTML tags they hold.
const trScript = (js) => js.replace(/'((?:[^'\\]|\\.)*[؀-ۿ](?:[^'\\]|\\.)*)'/g, (m, inner) => `'${inner.split(/(<[^>]+>)/).map((p) => (p.startsWith('<') ? p : tr(p).replace(/'/g, "\\'"))).join('')}'`);
/** The whole page in English: left to right, every fixed label translated, the data as it came. */
// Text that mixes English and Arabic (a name next to a date, «Search: قانون») gets each Arabic run in a right-to-left isolate,
// so the parts keep their order on an LTR page. Text that is all Arabic is left as it is.
function i18nIsolate(t) {
  if (!/[A-Za-z0-9]/.test(t.replace(/&#?\w+;/g, '').replace(/\u2067[^\u2069]*\u2069/g, '').replace(/[\u0600-\u06FF][\u0600-\u06FF\s«»،؛؟:.\-\d]*/g, ''))) return t;
  return t.replace(/(\u2067[^\u2069]*\u2069)|(«?[\u0600-\u06FF][\u0600-\u06FF\s«»،؛؟\-]*[\u0600-\u06FF»])|([\u0600-\u06FF])/g, (m, iso) => (iso ? m : `\u2067${m}\u2069`));
}
function toEnglish(html) {
  // Scripts, styles and typed text are set aside while the page text is translated, then put back.
  const kept = [];
  const keep = (x) => `\u0000${kept.push(x) - 1}\u0000`;
  return html.replace(/<html lang="ar" dir="rtl">/, '<html lang="en" dir="ltr">')
    .replace(/(<script>)([\s\S]*?)(<\/script>)/g, (m, a, js, b) => a + keep(trScript(js)) + b)
    .replace(/(<style>)([\s\S]*?)(<\/style>)/g, (m, a, css, b) => a + keep(css) + b)
    .replace(/(<textarea[^>]*>)([\s\S]*?)(<\/textarea>)/g, (m, a, v, b) => a + keep(v) + b)
    // Project refs such as «اج-2026-0001» are wrapped in a right-to-left isolate so they do not show reversed on an LTR page.
    .replace(/>([^<\u0000]+)</g, (m, t) => `>${i18nEnc(tr(i18nDec(t))).replace(/[\u0600-\u06FF]{1,4}-\d{4}-\d{2,5}/g, (r) => `\u2067${r}\u2069`).replace(/ ← /g, ' → ')
      .replace(/^[\s\S]*$/, i18nIsolate)}<`)
    .replace(/(\s(?:placeholder|aria-label|title|alt|data-l|label)=")([^"]*)(")/g, (m, a, v, b) => `${a}${i18nEnc(tr(i18nDec(v)))}${b}`)
    .replace(/\u0000(\d+)\u0000/g, (m, i) => kept[Number(i)]);
}
