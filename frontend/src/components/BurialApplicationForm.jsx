import { REQUIRED_DOCUMENTS, DOCUMENT_ACCEPT, MAX_DOCUMENT_SIZE_MB } from '../data/burialRequirements.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { findApplicationSubmission, submitBurialApplication } from '../api.js';
import CustomDatePicker from './CustomDatePicker.jsx';
import './BurialApplicationForm.css';
import { toTitleCase, titleCaseOnBlur } from '../utils/shared/titleCase.js';



const FUNERAL_HOMES = [
  'Alaala Funeral Homes',
  'St. Jude Funeral Homes',
  'New Funeraria Pagbilao',
  'Funeraria Constantino',
  'Abela Funeral Homes',
  'Others',
];

const isValidAge = value => /^\d{1,3}$/.test(value) && Number(value) <= 130;
const EDUCATIONAL_ATTAINMENT_OPTIONS = [
  'No Formal Education',
  'Elementary Level',
  'Elementary Graduate',
  'Junior High School Level',
  'Junior High School Graduate',
  'Senior High School Level',
  'Senior High School Graduate',
  'Vocational / Technical',
  'College Level',
  'College Graduate',
  'Postgraduate',
  'Other / Not Listed',
];
const OCCUPATION_OPTIONS = [
  'Employed (Private Sector)',
  'Government Employee',
  'Self-Employed',
  'Business Owner',
  'Overseas Filipino Worker',
  'Daily-Wage Worker / Laborer',
  'Farmer / Fisherfolk',
  'Student',
  'Homemaker',
  'Unemployed',
  'Retired',
  'Other / Not Listed',
];
const MONTHLY_INCOME_OPTIONS = [
  'No Income',
  'Below ₱10,000',
  '₱10,000–₱19,999',
  '₱20,000–₱29,999',
  '₱30,000–₱49,999',
  '₱50,000–₱99,999',
  '₱100,000 and above',
  'Prefer not to disclose',
];

export default function BurialApplicationForm({ active, userInfo, onSuccess }) {
  const [step, setStep] = useState(0);
  const [clientName, setClientName] = useState('');
  const [clientAge, setClientAge] = useState('');
  const [clientGender, setClientGender] = useState('');
  const [clientCivilStatus, setClientCivilStatus] = useState('');
  const [clientEducation, setClientEducation] = useState('');
  const [clientOccupation, setClientOccupation] = useState('');
  const [clientIncome, setClientIncome] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [deceasedFirstName, setDeceasedFirstName] = useState('');
  const [deceasedLastName, setDeceasedLastName] = useState('');
  const [deceasedMI, setDeceasedMI] = useState('');
  const [deceasedSuffix, setDeceasedSuffix] = useState('');
  const [deceasedDateOfBirth, setDeceasedDateOfBirth] = useState('');
  const [placeOfBirth, setPlaceOfBirth] = useState('');
  const [deceasedDateOfDeath, setDeceasedDateOfDeath] = useState('');
  const [deceasedAge, setDeceasedAge] = useState('');
  const [deceasedGender, setDeceasedGender] = useState('M');
  const [applicantRelationship, setApplicantRelationship] = useState('other');
  const [applicantBarangay, setApplicantBarangay] = useState('');
  const [applicantStreet, setApplicantStreet] = useState('');
  const [funeralHomeSelection, setFuneralHomeSelection] = useState('');
  const [funeralHomeOther, setFuneralHomeOther] = useState('');
  const [barangays, setBarangays] = useState([]);
  const [familyMembers, setFamilyMembers] = useState([]);
  const [files, setFiles] = useState({
    funeral_contract: null,
    death_certificate: null,
    deceased_valid_id: null,
    indigency: null,
    list_permit: null,
    valid_id: null,
  });
  const [error, setError] = useState('');
  const [invalidField, setInvalidField] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submissionInFlight = useRef(false);
  const submissionKey = useRef(null);
  const [uploadState, setUploadState] = useState(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const needsBarangays = step > 0 && barangays.length === 0;

  const missingDocuments = useMemo(
    () => REQUIRED_DOCUMENTS.filter((doc) => !files[doc.key]),
    [files]
  );

  useEffect(() => {
    const profileName = userInfo?.name || [userInfo?.first_name, userInfo?.last_name].filter(Boolean).join(' ');
    if (profileName && !clientName) setClientName(profileName);
  }, [userInfo, clientName]);

  useEffect(() => {
    if (deceasedDateOfBirth) {
      const birthDate = new Date(deceasedDateOfBirth);
      const endDate = deceasedDateOfDeath ? new Date(deceasedDateOfDeath) : new Date();
      
      let age = endDate.getFullYear() - birthDate.getFullYear();
      const m = endDate.getMonth() - birthDate.getMonth();
      if (m < 0 || (m === 0 && endDate.getDate() < birthDate.getDate())) {
        age--;
      }
      
      if (age >= 0) {
        setDeceasedAge(age.toString());
      }
    }
  }, [deceasedDateOfBirth, deceasedDateOfDeath]);

  useEffect(() => {
    if (!needsBarangays) return;
    const controller = new AbortController();
    // Fetch Barangays of Lucena City directly (City Code: 045624000)
    fetch('https://psgc.gitlab.io/api/cities-municipalities/045624000/barangays/', { signal: controller.signal })
      .then(res => res.json())
      .then(data => {
        if (!controller.signal.aborted) setBarangays(data.sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch(err => {
        if (!controller.signal.aborted) console.error('Failed to fetch barangays:', err);
      });
    return () => controller.abort();
  }, [needsBarangays]);

  const stepOneValid =
    (clientName || '').trim().length > 0 &&
    isValidAge(clientAge) &&
    clientGender && clientCivilStatus &&
    (clientEducation || '').trim().length > 0 &&
    (clientOccupation || '').trim().length > 0 &&
    (clientIncome || '').trim().length > 0 &&
    (clientAddress || '').trim().length > 0 &&
    (deceasedFirstName || '').trim().length > 0 &&
    (deceasedLastName || '').trim().length > 0 &&
    (deceasedDateOfBirth || '').trim().length > 0 &&
    (placeOfBirth || '').trim().length > 0 &&
    (deceasedDateOfDeath || '').trim().length > 0 &&
    (deceasedGender || '').trim().length > 0 &&
    (applicantRelationship || '').trim().length > 0 &&
    (funeralHomeSelection || '').trim().length > 0 &&
    (funeralHomeSelection !== 'Others' || (funeralHomeOther || '').trim().length > 0) &&
    (applicantBarangay);
  const canSubmit = stepOneValid && missingDocuments.length === 0;

  const handleFileChange = (key, event) => {
    const file = event.target.files?.[0] || null;
    if (file && file.size > MAX_DOCUMENT_SIZE_MB * 1024 * 1024) {
      setError(`The file selected for ${REQUIRED_DOCUMENTS.find(d => d.key === key)?.label || 'this document'} exceeds the ${MAX_DOCUMENT_SIZE_MB}MB limit.`);
      event.target.value = '';
      setFiles((current) => ({ ...current, [key]: null }));
      return;
    }
    setFiles((current) => ({ ...current, [key]: file }));
    setError('');
  };

  const scrollToTop = () => {
    const scrollOpts = { top: 0, behavior: 'smooth' };
    window.scrollTo(scrollOpts);
    document.querySelector('.pub-page')?.scrollTo(scrollOpts);
    document.getElementById('screen-public')?.scrollTo(scrollOpts);
  };

  const handleContinue = () => {
    if (!(clientName || '').trim()) {
      setInvalidField('clientName'); setError('Name of Client is required before continuing.'); scrollToTop(); return;
    }
    if (!isValidAge(clientAge)) {
      setInvalidField('clientAge'); setError('Enter a valid client age from 0 to 130.'); scrollToTop(); return;
    }
    const invalidFamilyAge = familyMembers.findIndex(member => member.age !== '' && !isValidAge(member.age));
    if (invalidFamilyAge !== -1) {
      setInvalidField(`familyAge-${invalidFamilyAge}`); setError(`Enter a whole-number age from 0 to 130 for Family Member ${invalidFamilyAge + 1}, or leave it blank.`); scrollToTop(); return;
    }
    if (!clientGender || !clientCivilStatus || !(clientEducation || '').trim() || !(clientOccupation || '').trim() || !(clientIncome || '').trim() || !(clientAddress || '').trim()) {
      const missing = !clientGender ? 'clientGender' : !clientCivilStatus ? 'clientCivilStatus' : !(clientEducation || '').trim() ? 'clientEducation' : !(clientOccupation || '').trim() ? 'clientOccupation' : !(clientIncome || '').trim() ? 'clientIncome' : 'clientAddress';
      setInvalidField(missing); setError('Please complete all required Client / Applicant Information fields.'); scrollToTop(); return;
    }
    if (!(deceasedFirstName || '').trim() || !(deceasedLastName || '').trim()) {
      setInvalidField(!(deceasedFirstName || '').trim() ? 'firstName' : 'lastName');
      setError('The first and last name of the deceased are required before continuing.');
      scrollToTop();
      return;
    }
    if (!(deceasedDateOfDeath || '').trim()) {
      setInvalidField('dateOfDeath');
      setError('The date of death is required before continuing.');
      scrollToTop();
      return;
    }
    if (!(deceasedDateOfBirth || '').trim()) {
      setInvalidField('dateOfBirth');
      setError('The date of birth is required to automatically calculate the age.');
      scrollToTop();
      return;
    }
    if (!(placeOfBirth || '').trim()) {
      setInvalidField('placeOfBirth');
      setError('Place of birth is required before continuing.');
      scrollToTop();
      return;
    }
    if (!deceasedGender) {
      setInvalidField('gender');
      setError('Please select the deceased’s gender.');
      scrollToTop();
      return;
    }
    if (!applicantRelationship) {
      setInvalidField('relationship');
      setError('Please select your relationship to the deceased.');
      scrollToTop();
      return;
    }
    if (!funeralHomeSelection) {
      setInvalidField('funeralHome');
      setError('Please select a funeral home.');
      scrollToTop();
      return;
    }
    if (funeralHomeSelection === 'Others' && !(funeralHomeOther || '').trim()) {
      setInvalidField('funeralHomeOther');
      setError('Please specify the funeral home name.');
      scrollToTop();
      return;
    }
    if (!applicantBarangay) {
      setInvalidField('barangay');
      setError('Please select a Barangay in Lucena City.');
      scrollToTop();
      return;
    }
    setError('');
    setInvalidField('');
    setStep(2);
    scrollToTop();
  };

  const handleBack = () => {
    setError('');
    setStep(1);
    scrollToTop();
  };

  const addFamilyMember = () => setFamilyMembers(current => [...current, { name: '', age: '', sex: '', civil_status: '', educational_attainment: '', occupation: '', income: '', relationship: '' }]);
  const updateFamilyMember = (index, field, value) => setFamilyMembers(current => current.map((member, memberIndex) => memberIndex === index ? { ...member, [field]: value } : member));
  const removeFamilyMember = index => setFamilyMembers(current => current.filter((_, memberIndex) => memberIndex !== index));

  const handleSubmit = async () => {
    if (submissionInFlight.current) return;
    submissionInFlight.current = true;
    setSubmitting(true);
    setUploadState({ phase: 'uploading', percent: null });
    setError('');
    const account = userInfo?.id || userInfo?.email;
    const keyStorage = account ? 'gravetrak:application-submission:' + account : null;

    try {
      let key = submissionKey.current;
      if (!key && keyStorage) {
        try { key = sessionStorage.getItem(keyStorage); } catch { /* The current form can still retry in memory. */ }
      }
      let receipt = null;
      if (key && account) {
        setUploadState({ phase: 'checking', percent: null });
        receipt = await findApplicationSubmission(key);
      }
      if (!key && account) {
        key = crypto.randomUUID();
        submissionKey.current = key;
        try { sessionStorage.setItem(keyStorage, key); } catch { /* Keep the key in memory if storage is blocked. */ }
      }
      const formData = new FormData();
      if (key && account) formData.append('submission_key', key);
      const fullName = `${deceasedFirstName.trim()} ${deceasedMI.trim() ? deceasedMI.trim() + ' ' : ''}${deceasedLastName.trim()}${deceasedSuffix.trim() ? ' ' + deceasedSuffix.trim() : ''}`.replace(/\s+/g, ' ').trim();
      
      let finalAge = deceasedAge.toString().trim();
      if (deceasedDateOfBirth) {
        const bDate = new Date(deceasedDateOfBirth);
        const eDate = deceasedDateOfDeath ? new Date(deceasedDateOfDeath) : new Date();
        let age = eDate.getFullYear() - bDate.getFullYear();
        const m = eDate.getMonth() - bDate.getMonth();
        if (m < 0 || (m === 0 && eDate.getDate() < bDate.getDate())) {
          age--;
        }
        if (!isNaN(age) && age >= 0) finalAge = age.toString();
      }

      formData.append('deceased_name', fullName);
      if (deceasedDateOfBirth) {
        formData.append('deceased_date_of_birth', deceasedDateOfBirth);
      }
      formData.append('deceased_date_of_death', deceasedDateOfDeath);
      formData.append('place_of_birth', placeOfBirth.trim());
      if (finalAge !== '') {
        formData.append('deceased_age', finalAge);
      }
      formData.append('deceased_gender', deceasedGender);
      formData.append('funeral_home', funeralHomeSelection === 'Others' ? funeralHomeOther.trim() : funeralHomeSelection);

      const finalApplicantName = clientName.trim();
      const finalApplicantEmail = userInfo?.email || 'no-reply@gravetrak.gov.ph';
      const finalApplicantPhone = userInfo?.contact_number || 'N/A';

      formData.append('applicant_name', finalApplicantName);
      formData.append('applicant_relationship', applicantRelationship);
      formData.append('applicant_contact_email', finalApplicantEmail);
      formData.append('applicant_contact_phone', finalApplicantPhone);
      formData.append('client_age', clientAge);
      formData.append('client_gender', clientGender);
      formData.append('client_civil_status', clientCivilStatus);
      formData.append('client_educational_attainment', clientEducation.trim());
      formData.append('client_occupation', clientOccupation.trim());
      formData.append('client_income', clientIncome.trim());
      formData.append('client_address', clientAddress.trim());
      formData.append('family_members', JSON.stringify(
        familyMembers
          .filter(member => member.name.trim())
          .map(member => ({ ...member, age: member.age === '' ? null : Number(member.age) }))
      ));
      
      const finalAddress = `${applicantStreet.trim() ? applicantStreet.trim() + ', ' : ''}${applicantBarangay}, Lucena City, Quezon, Philippines`;
      formData.append('applicant_address', finalAddress);
      
      REQUIRED_DOCUMENTS.forEach((doc) => {
        const file = files[doc.key];
        if (file) {
          formData.append(doc.key, file);
        }
      });

      if (!receipt) {
        setUploadState({ phase: 'uploading', percent: null });
        await submitBurialApplication(formData, (phase, percent) => setUploadState({ phase, percent }));
      }
      submissionKey.current = null;
      if (keyStorage) {
        try { sessionStorage.removeItem(keyStorage); } catch { /* The application was already saved. */ }
      }
      setShowConfirmModal(false);
      setStep(0);
      setClientName(''); setClientAge(''); setClientGender(''); setClientCivilStatus('');
      setClientEducation(''); setClientOccupation(''); setClientIncome(''); setClientAddress('');
      setFamilyMembers([]);
      setDeceasedFirstName('');
      setDeceasedLastName('');
      setDeceasedMI('');
      setDeceasedSuffix('');
      setDeceasedDateOfBirth('');
      setPlaceOfBirth('');
      setDeceasedDateOfDeath('');
      setDeceasedAge('');
      setDeceasedGender('M');
      setApplicantRelationship('other');
      setApplicantBarangay('');
      setApplicantStreet('');
      setFuneralHomeSelection('');
      setFuneralHomeOther('');
      setFiles({
        funeral_contract: null,
        death_certificate: null,
        deceased_valid_id: null,
        indigency: null,
        list_permit: null,
        valid_id: null,
      });

      if (onSuccess) {
        onSuccess();
      } else {
        setSuccess(receipt
          ? 'Your burial application was already received. Reference ' + receipt.application_id + '.'
          : 'Your burial application has been submitted successfully. A cemetery officer will review it shortly.');
      }
    } catch (err) {
      setShowConfirmModal(false);
      setError(err.message || 'Unable to submit the application at this time.');
    } finally {
      submissionInFlight.current = false;
      setSubmitting(false);
      setUploadState(null);
    }
  };

  return (
    <div className={`burial-application ${active ? '' : 'hidden'}`}>
      <div className="application-card">
          <ol className="application-progress" aria-label="Application progress">
            {['Requirements', 'Application details', 'Documents'].map((label, index) => (
              <li key={label} className={`progress-step ${step === index ? 'active' : ''} ${step > index ? 'complete' : ''}`} aria-current={step === index ? 'step' : undefined}>
                <span className="step-marker" aria-hidden="true">{step > index ? '✓' : index + 1}</span>
                <span className="step-label">{label}</span>
              </li>
            ))}
          </ol>

        {step > 0 && (
          <p className="application-draft-note">Your draft stays here while you use the map or switch pages in the portal.</p>
        )}
        {success ? (
          <div className="application-success" role="status">{success}</div>
        ) : null}
        {error && <div className="application-error" role="alert">{error}</div>}

        {step === 0 ? (
          <div className="application-step">
            <div className="application-section-intro">
              <h2>Prepare your documents</h2>
              <p>Have a clear photo or scanned copy of each document ready before you begin.</p>
              <div className="application-format-note">{REQUIRED_DOCUMENTS.length} required documents <span aria-hidden="true">·</span> PDF, JPG or PNG <span aria-hidden="true">·</span> Up to {MAX_DOCUMENT_SIZE_MB} MB per file</div>
            </div>
            
            <div className="application-requirements">
              {REQUIRED_DOCUMENTS.map((doc, index) => (
                <div key={doc.key} className="application-requirement">
                  <div className="requirement-number" aria-hidden="true">
                    {index + 1}
                  </div>
                  <div>
                    <h3>{doc.label}</h3>
                    <p>{doc.hint}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="application-actions">
              <p>You can review your details before submitting.</p>
              <button className="btn btn-primary" type="button" onClick={() => { setStep(1); setSuccess(''); scrollToTop(); }}>
                Start application <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        ) : step === 1 ? (
          active && <div className="application-step application-details-step">
            <h2 className="application-details-heading">Client / Applicant Information</h2>
            <div className="application-field-grid">
              <div className="field"><label className="field-label" htmlFor="application-clientName">Name of Client</label><input id="application-clientName" aria-invalid={invalidField === 'clientName'} className="field-input" value={clientName} autoCapitalize="words" onBlur={titleCaseOnBlur(setClientName)} onChange={e => setClientName(e.target.value)} placeholder="Enter complete name" /></div>
              <div className="field">
                <label className="field-label" htmlFor="application-client-age">Age (years)</label>
                <input id="application-client-age" className="field-input" type="number" inputMode="numeric" min="0" max="130" step="1" placeholder="e.g. 35" value={clientAge} onChange={e => { setClientAge(e.target.value); if (invalidField === 'clientAge') setInvalidField(''); }} aria-invalid={invalidField === 'clientAge'} aria-describedby="application-client-age-hint" required />
                <small id="application-client-age-hint" style={{ color: 'var(--text-muted)' }}>Enter age in completed years (0–130).</small>
              </div>
              <div className="field"><label className="field-label" htmlFor="application-clientGender">Gender</label><select id="application-clientGender" aria-invalid={invalidField === 'clientGender'} className="field-input" value={clientGender} onChange={e => setClientGender(e.target.value)}><option value="">Select Gender</option><option value="M">Male</option><option value="F">Female</option><option value="O">Other</option></select></div>
              <div className="field"><label className="field-label" htmlFor="application-clientCivilStatus">Civil Status</label><select id="application-clientCivilStatus" aria-invalid={invalidField === 'clientCivilStatus'} className="field-input" value={clientCivilStatus} onChange={e => setClientCivilStatus(e.target.value)}><option value="">Select Civil Status</option><option value="Single">Single</option><option value="Married">Married</option><option value="Widowed">Widowed</option><option value="Separated">Separated</option><option value="Other">Other</option></select></div>
            </div>
            <div className="application-field-grid">
              <div className="field"><label className="field-label" htmlFor="application-clientEducation">Educational Attainment</label><select id="application-clientEducation" aria-invalid={invalidField === 'clientEducation'} className="field-input" value={clientEducation} onChange={e => setClientEducation(e.target.value)} required><option value="">Select Educational Attainment</option>{EDUCATIONAL_ATTAINMENT_OPTIONS.map(option => <option key={option} value={option}>{option}</option>)}</select></div>
              <div className="field"><label className="field-label" htmlFor="application-clientOccupation">Occupation</label><select id="application-clientOccupation" aria-invalid={invalidField === 'clientOccupation'} className="field-input" value={clientOccupation} onChange={e => setClientOccupation(e.target.value)} required><option value="">Select Occupation</option>{OCCUPATION_OPTIONS.map(option => <option key={option} value={option}>{option}</option>)}</select></div>
              <div className="field"><label className="field-label" htmlFor="application-clientIncome">Monthly Income</label><select id="application-clientIncome" aria-invalid={invalidField === 'clientIncome'} className="field-input" value={clientIncome} onChange={e => setClientIncome(e.target.value)} required><option value="">Select Monthly Income</option>{MONTHLY_INCOME_OPTIONS.map(option => <option key={option} value={option}>{option}</option>)}</select></div>
            </div>
            <div className="field"><label className="field-label" htmlFor="application-clientAddress">Client Address</label><textarea id="application-clientAddress" aria-invalid={invalidField === 'clientAddress'} className="field-input" value={clientAddress} autoCapitalize="words" onBlur={titleCaseOnBlur(setClientAddress, 'text')} onChange={e => setClientAddress(e.target.value)} placeholder="Enter complete client address" rows="2" style={{ resize: 'vertical' }} /></div>
            <h2 className="application-details-heading">Deceased Information</h2>
            <div className="application-field-grid">
              <div className="field">
                <label className="field-label" htmlFor="application-deceasedFirstName">First Name</label>
                <input id="application-deceasedFirstName"
                  className="field-input"
                  type="text"
                  placeholder="First name"
                  value={deceasedFirstName}
                  autoCapitalize="words" onBlur={titleCaseOnBlur(setDeceasedFirstName)}
                  aria-invalid={invalidField === 'firstName'}
                  style={invalidField === 'firstName' ? { borderColor: '#ef4444' } : undefined}
                  onChange={(event) => setDeceasedFirstName(event.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="application-deceasedLastName">Last Name</label>
                <input id="application-deceasedLastName"
                  className="field-input"
                  type="text"
                  placeholder="Last name"
                  value={deceasedLastName}
                  autoCapitalize="words" onBlur={titleCaseOnBlur(setDeceasedLastName)}
                  aria-invalid={invalidField === 'lastName'}
                  style={invalidField === 'lastName' ? { borderColor: '#ef4444' } : undefined}
                  onChange={(event) => setDeceasedLastName(event.target.value)}
                />
              </div>
            </div>

            <div className="application-field-grid">
              <div className="field">
                <label className="field-label" htmlFor="application-deceasedMI">Middle Initial (Optional)</label>
                <input id="application-deceasedMI"
                  className="field-input"
                  type="text"
                  maxLength="5"
                  placeholder="M.I."
                  value={deceasedMI}
                  autoCapitalize="characters" onBlur={titleCaseOnBlur(setDeceasedMI)}
                  onChange={(event) => setDeceasedMI(event.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="application-deceasedSuffix">Suffix (Optional)</label>
                <input id="application-deceasedSuffix"
                  className="field-input"
                  type="text"
                  placeholder="e.g. Jr., Sr., III"
                  value={deceasedSuffix}
                  autoCapitalize="words" onBlur={titleCaseOnBlur(setDeceasedSuffix, 'suffix')}
                  onChange={(event) => setDeceasedSuffix(event.target.value)}
                />
              </div>
            </div>

          <div className="application-field-grid">
            <div className="field">
              <label className="field-label">Date of Birth</label>
              <CustomDatePicker
                value={deceasedDateOfBirth}
                onChange={(event) => setDeceasedDateOfBirth(event.target.value)}
                placeholder="Select Date"
                maxDate="today"
                invalid={invalidField === 'dateOfBirth'}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="application-placeOfBirth">Place of Birth</label>
              <input id="application-placeOfBirth"
                className="field-input"
                type="text"
                placeholder="Enter city/municipality and province"
                value={placeOfBirth}
                autoCapitalize="words" onBlur={titleCaseOnBlur(setPlaceOfBirth, 'text')}
                aria-invalid={invalidField === 'placeOfBirth'}
                style={invalidField === 'placeOfBirth' ? { borderColor: '#ef4444' } : undefined}
                onChange={(event) => setPlaceOfBirth(event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label className="field-label">Date of Death</label>
              <CustomDatePicker
                value={deceasedDateOfDeath}
                onChange={(event) => setDeceasedDateOfDeath(event.target.value)}
                placeholder="Select Date"
                maxDate="today"
                invalid={invalidField === 'dateOfDeath'}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="application-deceasedGender">Gender</label>
              <select id="application-deceasedGender"
                className="field-input"
                value={deceasedGender}
                aria-invalid={invalidField === 'gender'}
                style={invalidField === 'gender' ? { borderColor: '#ef4444' } : undefined}
                onChange={(event) => setDeceasedGender(event.target.value)}
              >
                <option value="M">Male</option>
                <option value="F">Female</option>
                <option value="O">Other</option>
              </select>
            </div>
          </div>

            <h2 className="application-details-heading">Burial / Contact Information</h2>
            <div className="field">
              <label className="field-label" htmlFor="application-applicantRelationship">Relationship to Deceased</label>
              <select id="application-applicantRelationship"
                className="field-input"
                value={applicantRelationship}
                aria-invalid={invalidField === 'relationship'}
                style={invalidField === 'relationship' ? { borderColor: '#ef4444' } : undefined}
                onChange={(event) => setApplicantRelationship(event.target.value)}
              >
                <option value="spouse">Spouse</option>
                <option value="child">Child</option>
                <option value="parent">Parent</option>
                <option value="sibling">Sibling</option>
                <option value="grandchild">Grandchild</option>
                <option value="relative">Other Relative</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="application-funeralHomeSelection">Funeral Home</label>
              <select id="application-funeralHomeSelection"
                className="field-input"
                value={funeralHomeSelection}
                aria-invalid={invalidField === 'funeralHome'}
                style={invalidField === 'funeralHome' ? { borderColor: '#ef4444' } : undefined}
                onChange={(event) => {
                  const value = event.target.value;
                  setFuneralHomeSelection(value);
                  if (value !== 'Others') setFuneralHomeOther('');
                }}
                required
              >
                <option value="">Select Funeral Home</option>
                {FUNERAL_HOMES.map((home) => <option key={home} value={home}>{home}</option>)}
              </select>
            </div>

            {funeralHomeSelection === 'Others' && (
              <div className="field" style={{ animation: 'fadeIn 180ms ease-out' }}>
                <label className="field-label" htmlFor="application-funeralHomeOther">Specify Funeral Home</label>
                <input id="application-funeralHomeOther"
                  className="field-input"
                  type="text"
                  placeholder="Enter funeral home name"
                  value={funeralHomeOther}
                  autoCapitalize="words" onBlur={titleCaseOnBlur(setFuneralHomeOther, 'text')}
                  aria-invalid={invalidField === 'funeralHomeOther'}
                  style={invalidField === 'funeralHomeOther' ? { borderColor: '#ef4444' } : undefined}
                  onChange={(event) => setFuneralHomeOther(event.target.value)}
                  required
                  autoFocus
                />
              </div>
            )}

            <div className="application-field-grid">
              <div className="field">
                <label className="field-label">City / Municipality</label>
                <input
                  className="field-input"
                  value="Lucena City"
                  disabled
                  style={{ background: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)', cursor: 'not-allowed' }}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="application-applicantBarangay">Barangay</label>
                <select id="application-applicantBarangay"
                  className="field-input"
                  value={applicantBarangay}
                  aria-invalid={invalidField === 'barangay'}
                  style={invalidField === 'barangay' ? { borderColor: '#ef4444' } : undefined}
                  onChange={(e) => setApplicantBarangay(e.target.value)}
                >
                  <option value="">Select Barangay</option>
                  {barangays.map(b => (
                    <option key={b.code} value={b.name}>{b.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="application-applicantStreet">House No. / Street (Optional)</label>
              <input id="application-applicantStreet"
                type="text"
                className="field-input"
                placeholder="Enter house number, block, street"
                value={applicantStreet}
                autoCapitalize="words" onBlur={titleCaseOnBlur(setApplicantStreet, 'text')}
                onChange={(event) => setApplicantStreet(event.target.value)}
              />
            </div>

            <div className="application-details-heading application-family-heading">
              <h2>Family Composition <small>(Optional)</small></h2>
              <button className="btn btn-ghost btn-sm" type="button" onClick={addFamilyMember}>+ Add Family Member</button>
            </div>
            {familyMembers.length === 0 && <p className="application-family-empty">No family members added.</p>}
            <div style={{ display: 'grid', gap: 12 }}>
              {familyMembers.map((member, index) => (
                <div key={index} className="application-family-member">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}><strong>Family Member {index + 1}</strong><button className="btn btn-ghost btn-sm" type="button" onClick={() => removeFamilyMember(index)} style={{ color: 'var(--red)' }}>Remove</button></div>
                  <div className="application-field-grid">
                    <div className="field"><label className="field-label">Name</label><input className="field-input" value={member.name} autoCapitalize="words" onBlur={titleCaseOnBlur(value => updateFamilyMember(index, 'name', value))} onChange={e => updateFamilyMember(index, 'name', e.target.value)} /></div>
                    <div className="field">
                      <label className="field-label" htmlFor={`application-family-age-${index}`}>Age (years)</label>
                      <input id={`application-family-age-${index}`} className="field-input" type="number" inputMode="numeric" min="0" max="130" step="1" placeholder="e.g. 25" value={member.age} onChange={e => { updateFamilyMember(index, 'age', e.target.value); if (invalidField === `familyAge-${index}`) setInvalidField(''); }} aria-invalid={invalidField === `familyAge-${index}`} aria-describedby={`application-family-age-hint-${index}`} />
                      <small id={`application-family-age-hint-${index}`} style={{ color: 'var(--text-muted)' }}>0–130 years; leave blank if unknown.</small>
                    </div>
                    <div className="field"><label className="field-label">Sex</label><select className="field-input" value={member.sex} onChange={e => updateFamilyMember(index, 'sex', e.target.value)}><option value="">Select</option><option value="M">Male</option><option value="F">Female</option><option value="O">Other</option></select></div>
                    <div className="field"><label className="field-label">Civil Status</label><input className="field-input" value={member.civil_status} autoCapitalize="words" onBlur={titleCaseOnBlur(value => updateFamilyMember(index, 'civil_status', value), 'text')} onChange={e => updateFamilyMember(index, 'civil_status', e.target.value)} /></div>
                    <div className="field"><label className="field-label">Educational Attainment</label><select className="field-input" value={member.educational_attainment} onChange={e => updateFamilyMember(index, 'educational_attainment', e.target.value)}><option value="">Select Educational Attainment</option>{EDUCATIONAL_ATTAINMENT_OPTIONS.map(option => <option key={option} value={option}>{option}</option>)}</select></div>
                    <div className="field"><label className="field-label">Occupation</label><select className="field-input" value={member.occupation} onChange={e => updateFamilyMember(index, 'occupation', e.target.value)}><option value="">Select Occupation</option>{OCCUPATION_OPTIONS.map(option => <option key={option} value={option}>{option}</option>)}</select></div>
                    <div className="field"><label className="field-label">Monthly Income</label><select className="field-input" value={member.income} onChange={e => updateFamilyMember(index, 'income', e.target.value)}><option value="">Select Monthly Income</option>{MONTHLY_INCOME_OPTIONS.map(option => <option key={option} value={option}>{option}</option>)}</select></div>
                    <div className="field"><label className="field-label">Relationship</label><input className="field-input" value={member.relationship} autoCapitalize="words" onBlur={titleCaseOnBlur(value => updateFamilyMember(index, 'relationship', value), 'text')} onChange={e => updateFamilyMember(index, 'relationship', e.target.value)} /></div>
                  </div>
                </div>
              ))}
            </div>

            <div className="application-note">
              Required fields must be completed. The system will not allow submission until all required documents are attached.
            </div>

            <div className="application-actions application-actions--centered">
              <button className="btn btn-ghost" type="button" onClick={() => { setStep(0); setError(''); scrollToTop(); }}>
                Back to Requirements
              </button>
              <button className="btn btn-primary" type="button" onClick={handleContinue}>
                Continue to Document Upload
              </button>
            </div>
          </div>
        ) : (
          <div className="application-step">
            <div className="application-section-intro">
              <h2>Upload supporting documents</h2>
              <p>Attach one file for each requirement. Make sure names, dates and signatures are readable.</p>
              <div className="application-upload-progress" role="status">{REQUIRED_DOCUMENTS.length - missingDocuments.length} of {REQUIRED_DOCUMENTS.length} documents attached</div>
              <progress aria-label="Documents attached" value={REQUIRED_DOCUMENTS.length - missingDocuments.length} max={REQUIRED_DOCUMENTS.length} />
            </div>
            <div className="uploads-grid">
              {REQUIRED_DOCUMENTS.map((doc) => (
                <div key={doc.key} className={`upload-card${files[doc.key] ? ' has-file' : ''}`}>
                  <span className="upload-state">{files[doc.key] ? '✓ Attached' : 'Required'}</span>
                  <label className="upload-label" htmlFor={`application-upload-${doc.key}`}>{doc.label}</label>
                  <p className="upload-hint" id={`application-upload-hint-${doc.key}`}>{doc.hint}</p>
                  <input
                    id={`application-upload-${doc.key}`}
                    aria-describedby={`application-upload-hint-${doc.key} application-file-formats`}
                    type="file"
                    accept={DOCUMENT_ACCEPT}
                    disabled={submitting}
                    onChange={(event) => handleFileChange(doc.key, event)}
                  />
                  {files[doc.key] ? (
                    <div className="upload-file-name">{files[doc.key].name} <span>({(files[doc.key].size / 1024 / 1024).toFixed(2)} MB)</span></div>
                  ) : (
                    <div className="upload-placeholder">Choose a file to attach this document.</div>
                  )}
                </div>
              ))}
            </div>

            <div className="application-note" id="application-file-formats">
              PDF, JPG, JPEG or PNG · Maximum {MAX_DOCUMENT_SIZE_MB} MB per file. You can choose another file to replace an attachment.
            </div>

            <div className="application-actions application-actions--centered">
              <button className="btn btn-ghost" type="button" onClick={handleBack} disabled={submitting}>
                Back to Details
              </button>
              <button className="btn btn-primary" type="button" onClick={() => {
                scrollToTop();
                if (!canSubmit) {
                  setError('All required documents must be uploaded before submission.');
                  return;
                }
                setShowConfirmModal(true);
              }} disabled={submitting} style={!canSubmit ? { opacity: 0.7 } : {}}>
                {submitting ? 'Submitting...' : 'Review application'}
              </button>
            </div>
          </div>
        )}
      </div>

      {showConfirmModal && (
        <div className="modal-overlay open" onClick={() => !submitting && setShowConfirmModal(false)} style={{ zIndex: 100000 }}>
          <div className="modal confirm-submission-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-submission-title" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title" id="confirm-submission-title">Review your application</h2>
              <button className="modal-close" aria-label="Close review" onClick={() => !submitting && setShowConfirmModal(false)} disabled={submitting}>×</button>
            </div>
            <div className="modal-body">
              <p className="application-review-intro">Check these details before sending your request to the cemetery office.</p>
              <dl className="application-review-summary">
                <div><dt>Applicant</dt><dd>{clientName}</dd></div>
                <div><dt>Deceased</dt><dd>{[deceasedFirstName, deceasedMI, deceasedLastName, deceasedSuffix].filter(Boolean).join(' ')}</dd></div>
                <div><dt>Date of death</dt><dd>{deceasedDateOfDeath}</dd></div>
                <div><dt>Funeral home</dt><dd>{funeralHomeSelection === 'Others' ? funeralHomeOther : funeralHomeSelection}</dd></div>
                <div><dt>Documents</dt><dd>{REQUIRED_DOCUMENTS.length - missingDocuments.length} attached</dd></div>
              </dl>
              <div className="application-actions">
                <button className="btn btn-ghost" onClick={() => setShowConfirmModal(false)} disabled={submitting}>Back to application</button>
                {submitting && <div role="status" className="application-upload-status">
                  {uploadState?.phase === 'checking' ? 'Checking for an existing submission?'
                    : uploadState?.phase === 'saving' ? 'Documents uploaded. Saving your application?'
                    : uploadState?.percent == null ? 'Uploading documents?' : 'Uploading documents ? ' + uploadState.percent + '%'}
                  {uploadState?.phase === 'uploading' && <progress aria-label="Document upload progress"
                    max={100} value={uploadState.percent ?? undefined} />}
                </div>}
                <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
                  {submitting ? 'Submitting...' : 'Submit application'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
