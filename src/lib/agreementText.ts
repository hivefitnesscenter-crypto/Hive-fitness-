export const DEFAULT_AGREEMENT_ID = 'agr_hf_ma_v2_0';
export const DEFAULT_AGREEMENT_VERSION = 'HF-MA-V2.0';
export const DEFAULT_AGREEMENT_TITLE = 'HiveFitness Membership Agreement, Rules & Policies';

export interface LegalSection {
  id: 'terms' | 'privacy' | 'company_rules' | 'membership_policy';
  title: string;
  subtitle: string;
  body: string[];
}

export const IMPORTANT_MEMBERSHIP_RULES: string[] = [
  '1. Membership must be renewed before its expiry date.',
  '2. Expired memberships cannot access gym facilities or check-in verification.',
  '3. Membership freeze or extension requires prior Management approval.',
  '4. All fees paid (including joining, renewal, and promotional plans) are strictly non-refundable.',
  '5. Members must check in using verified facility attendance inside the active gym perimeter.',
  '6. Daily body weight check-in and check-out logs are append-only and cannot be overwritten by members.',
  '7. Members are responsible for following equipment safety guidelines and trainer instructions.',
  '8. Sharing member credentials, QR access, or membership privileges with third parties is strictly prohibited.',
  '9. Management reserves the right to suspend or cancel access for policy breaches or unsafe conduct.',
];

export const LEGAL_SECTIONS: LegalSection[] = [
  {
    id: 'terms',
    title: '1. Terms and Conditions',
    subtitle: 'Binding agreement governing facility access, safety & code of conduct',
    body: [
      'This Membership Terms & Conditions Agreement is entered into between HiveFitness ("Club", "Management") and the registered Member ("You"). By checking the confirmation box and clicking Accept & Continue, you agree to comply with all HiveFitness policies, training safety rules, and digital attendance protocols.',
      'Physical exercise involves inherent risks of muscle strain, cardiovascular exertion, or injury. You confirm that all health disclosures provided in your 10-point Medical Questionnaire are truthful and complete, and you assume ordinary risks associated with physical training.',
      'HiveFitness Management reserves the right to revise facility hours, equipment availability, package pricing, and policy terms with notice. Continued use of the application and gym premises constitutes acceptance of active terms.',
    ],
  },
  {
    id: 'privacy',
    title: '2. Privacy Policy',
    subtitle: 'Protection of personal info, medical records, location verification & CCTV',
    body: [
      'HiveFitness collects your identity details (Full Name, Mobile Number, Email Address), health declarations, attendance GPS verification coordinates at check-in/check-out, and daily weight history strictly for member safety, gym security, and fitness tracking.',
      'GPS location is checked ONLY during active check-in and check-out actions to confirm you are within the authorized HiveFitness facility radius. Continuous background tracking is never performed.',
      'Your medical history is kept confidential. Only Administration and specifically authorized Trainers/Staff with verified safety access permissions can view health disclosures needed for safe coaching. Private contact and payment records are strictly hidden from standard Staff/Trainer views.',
      'Common training and reception areas operate 24/7 CCTV surveillance for safety; washrooms and changing rooms remain strictly camera-free.',
    ],
  },
  {
    id: 'company_rules',
    title: '3. Company Rules and Regulations',
    subtitle: 'Gym etiquette, hygiene, equipment care & discipline',
    body: [
      'Clean indoor athletic footwear, appropriate workout attire, and a personal gym towel are mandatory on the training floor at all times.',
      'All dumbbells, barbells, weight plates, and accessories must be re-racked after use, and benches/machines wiped down after each set.',
      'Outside freelance personal training, soliciting, abusive behavior, photography of other members without consent, or intentional equipment damage will lead to immediate suspension without refund.',
      'HiveFitness is not responsible for unattended personal valuables. Please secure belongings in designated storage areas.',
    ],
  },
  {
    id: 'membership_policy',
    title: '4. Membership Rules and Payment Policy',
    subtitle: 'Package validity, UPI/Card payments, non-refundable clause, freeze & extension',
    body: [
      'HiveFitness offers four official membership packages: Monthly (1 Month), Quarterly (3 Months), Half-Yearly (6 Months), and Yearly (12 Months), configurable by Administration along with applicable promotional or festival discounts.',
      'Membership payments may be completed via UPI / Google Pay or authorized Card Payment Gateway. All fees are non-refundable and non-transferable once paid.',
      'Membership validity expires automatically on the expiry date (Asia/Kolkata IST). Expired memberships are restricted from gym check-in until renewed.',
      'Membership Freeze/Hold or Extension requests must be submitted through the app and require explicit Management approval before taking effect.',
    ],
  },
];

export const MEMBER_DECLARATION_TEXT =
  'I confirm that I have read and understood the Terms and Conditions, Privacy Policy, Company Rules and Regulations, Membership Rules and Payment Policy, and all 9 Important Membership Rules above. I agree to abide by all HiveFitness regulations, confirm my medical declarations are accurate, and acknowledge that all membership payments are non-refundable.';

export const DEFAULT_AGREEMENT_CONTENT = `HIVEFITNESS – COMPLETE MEMBERSHIP AGREEMENT, RULES & POLICIES (VERSION: ${DEFAULT_AGREEMENT_VERSION})

${LEGAL_SECTIONS.map((s) => `${s.title.toUpperCase()}\n${s.body.map((p) => `• ${p}`).join('\n')}`).join('\n\n')}

IMPORTANT MEMBERSHIP RULES:
${IMPORTANT_MEMBERSHIP_RULES.join('\n')}

MEMBER DECLARATION:
${MEMBER_DECLARATION_TEXT}`;
