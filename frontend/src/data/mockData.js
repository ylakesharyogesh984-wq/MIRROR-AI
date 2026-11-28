export const ONBOARDING_SLIDES = [
  {
    id: 'vision',
    eyebrow: 'VISUAL INTELLIGENCE',
    title: 'See Beyond the Frame',
    description:
      'Point your camera at hardware, labels, whiteboards, or printed pages for instant structured clarity.',
    icon: 'scan-outline',
    accent: 'cyan',
  },
  {
    id: 'voice-docs',
    eyebrow: 'VOICE & DOCUMENTS',
    title: 'Talk Naturally. Read Faster.',
    description:
      'Switch effortlessly between hands-free voice guidance and deep document summaries without breaking focus.',
    icon: 'mic-outline',
    accent: 'bronze',
  },
  {
    id: 'vault',
    eyebrow: 'PERSONAL MEMORY',
    title: 'Save What Matters Locally',
    description:
      'Keep key answers, extracted numbers, and visual notes organized in your private SQLite-backed vault.',
    icon: 'bookmark-outline',
    accent: 'cyan',
  },
];

export const INITIAL_SCANS = [
  {
    id: 'scan-1',
    title: 'USB-C PD Power Board',
    category: 'Object',
    timestamp: '10m ago',
    confidence: '98%',
    summary:
      'Identified IP2721 buck-boost controller with 20V/3.25A negotiation resistors. Recommended checking R2 thermal rating.',
    saved: true,
  },
  {
    id: 'scan-2',
    title: 'Boutique Coffee Roaster Label',
    category: 'Text',
    timestamp: '2h ago',
    confidence: '96%',
    summary:
      'Washed Ethiopian Yirgacheffe, roasted Nov 24. Tasting notes extracted: bergamot, roasted cacao, honeyed stone fruit.',
    saved: false,
  },
  {
    id: 'scan-3',
    title: 'Studio Desk Wiring Diagram',
    category: 'Scene',
    timestamp: 'Yesterday',
    confidence: '94%',
    summary:
      'Mapped 3-monitor Thunderbolt dock topology; flagged daisy-chain bandwidth bottleneck on display 3.',
    saved: true,
  },
  {
    id: 'scan-4',
    title: 'Python FastAPI Route Snippet',
    category: 'Code',
    timestamp: '2d ago',
    confidence: '99%',
    summary:
      'Detected synchronous SQLite call inside async route handler. Suggested offloading or wrapping in dependency context.',
    saved: false,
  },
];

export const INITIAL_CONVERSATIONS = [
  {
    id: 'conv-1',
    title: 'Thunderbolt Dock Bandwidth',
    updatedAt: '18m ago',
    preview: 'Dual 4K60 over single TB4 cable uses DSC compression cleanly.',
    messages: [
      {
        id: 'm-1',
        role: 'user',
        text: 'Can one Thunderbolt 4 port drive two 4K 60Hz displays plus gigabit ethernet?',
        timestamp: '11:02 AM',
      },
      {
        id: 'm-2',
        role: 'assistant',
        text: 'Yes. Thunderbolt 4 provides 40 Gbps total bandwidth, reserving enough DisplayPort tunnels for dual 4K at 60Hz while leaving headroom for USB 3.2 peripherals and Gigabit Ethernet.',
        timestamp: '11:02 AM',
        saved: true,
      },
    ],
  },
  {
    id: 'conv-2',
    title: 'Lease Renewal Clause Check',
    updatedAt: 'Yesterday',
    preview: 'Notice period is 60 days prior to term end with automatic 4% cap.',
    messages: [
      {
        id: 'm-3',
        role: 'user',
        text: 'Summarize the renewal penalty and notice window from my uploaded lease.',
        timestamp: 'Yesterday',
      },
      {
        id: 'm-4',
        role: 'assistant',
        text: 'Section 14 requires written notice 60 days before expiration. Late renewal triggers a 1.25x month-to-month holdover rate, while on-time renewal caps annual increase at 4%.',
        timestamp: 'Yesterday',
        saved: false,
      },
    ],
  },
];

export const INITIAL_DOCUMENTS = [
  {
    id: 'doc-1',
    title: 'Commercial_Lease_2026.pdf',
    fileType: 'PDF • 12 pages',
    updatedAt: 'Updated 1h ago',
    summary:
      '36-month studio workspace agreement with a 60-day renewal notice window, 4% annual escalation cap, and included fiber internet SLA.',
    keyPoints: [
      'Monthly base rent: $2,450 due on the 1st with 5-day grace period',
      'Security deposit: $2,450 refundable within 21 days of handover',
      'Early termination fee equals 2 months base rent after month 12',
    ],
    qaSample: {
      question: 'What happens if I miss the 60-day notice?',
      answer:
        'The lease converts to month-to-month holdover status at 125% of current base rent until written notice is delivered.',
    },
  },
  {
    id: 'doc-2',
    title: 'Hardware_Prototype_BOM.csv',
    fileType: 'CSV • 48 line items',
    updatedAt: 'Updated yesterday',
    summary:
      'Bill of Materials for custom USB-C sensor node. Total unit cost at qty-100 is $18.42, with 2 components showing 6-week lead times.',
    keyPoints: [
      'Primary MCU accounts for 38% of unit BOM cost ($7.00)',
      'Two 0402 ceramic capacitors flagged for alternate sourcing',
      'Estimated assembly turnaround: 11 business days',
    ],
    qaSample: {
      question: 'Which parts have the longest lead time?',
      answer:
        'The USB-C PD controller (IP2721) and high-precision MEMS sensor currently carry a 6-week distributor lead time.',
    },
  },
  {
    id: 'doc-3',
    title: 'Annual_Wellness_Panel.pdf',
    fileType: 'PDF • 4 pages',
    updatedAt: 'Updated 3d ago',
    summary:
      'Routine metabolic and lipid panel. All primary markers sit inside standard reference ranges except mildly low Vitamin D (24 ng/mL).',
    keyPoints: [
      'Fasting glucose: 88 mg/dL (Reference: 70–99)',
      'Total cholesterol: 174 mg/dL, HDL: 58 mg/dL',
      'Vitamin D 25-OH: 24 ng/mL (Suggested target: 30–50)',
    ],
    qaSample: {
      question: 'Are any markers flagged outside normal range?',
      answer:
        'Only Vitamin D (24 ng/mL) sits slightly below the 30 ng/mL threshold; all other listed blood markers are within range.',
    },
  },
];

export const INITIAL_SAVED_ITEMS = [
  {
    id: 'saved-1',
    title: 'Thunderbolt 4 Dual-4K Headroom',
    category: 'Assistant',
    source: 'AI Chat',
    timestamp: '18m ago',
    content:
      'Thunderbolt 4 allocates 40 Gbps total bandwidth, supporting dual 4K 60Hz displays alongside Gigabit Ethernet and USB 3.2 accessories.',
  },
  {
    id: 'saved-2',
    title: 'USB-C PD Power Board Notes',
    category: 'Vision',
    source: 'AI Scanner',
    timestamp: '10m ago',
    content:
      'IP2721 buck-boost controller configured for 20V/3.25A PD profile. Verify R2 resistor thermal dissipation under sustained 65W load.',
  },
  {
    id: 'saved-3',
    title: 'Lease 60-Day Renewal Clause',
    category: 'Document',
    source: 'Commercial_Lease_2026.pdf',
    timestamp: 'Yesterday',
    content:
      'Submit written renewal notice 60 days prior to term end to lock the 4% escalation cap and avoid 1.25x holdover pricing.',
  },
];

export const DISCOVER_CAPABILITIES = [
  {
    id: 'cap-vision',
    title: 'Visual Object & Circuit Scan',
    subtitle: 'Identify hardware, labels, or spatial setups in seconds.',
    badge: 'VISION',
    icon: 'aperture-outline',
    targetScreen: 'Scanner',
    params: { initialMode: 'Object' },
  },
  {
    id: 'cap-doc',
    title: 'Contract & PDF Intelligence',
    subtitle: 'Extract obligations, numbers, and instant Q&A from files.',
    badge: 'DOCUMENTS',
    icon: 'document-text-outline',
    targetScreen: 'Document',
    params: {},
  },
  {
    id: 'cap-voice',
    title: 'Hands-Free Voice Companion',
    subtitle: 'Conversational audio briefing and rapid capture.',
    badge: 'VOICE',
    icon: 'mic-outline',
    targetScreen: 'Voice',
    params: {},
  },
  {
    id: 'cap-vault',
    title: 'Curated Knowledge Vault',
    subtitle: 'Review saved AI insights, scans, and document highlights.',
    badge: 'VAULT',
    icon: 'bookmarks-outline',
    targetScreen: 'SavedItems',
    params: {},
  },
];

export const PROMPT_IDEAS = [
  'Break down the key risks in my latest PDF contract',
  'Compare 3 fast ways to organize captured scan notes',
  'Draft a concise morning checklist from yesterday’s sessions',
  'Explain what to inspect on a 65W USB-C power board',
];
