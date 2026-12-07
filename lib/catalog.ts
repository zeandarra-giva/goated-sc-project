// Sample catalog: root causes, the starting resolution codes and the issue templates the
// ServiceNow simulator draws from. All fictional, safe for a public repo.
import type { Person } from './types'

export const ROOT_CAUSES: Record<string, { label: string; subs: Record<string, string> }> = {
  NET: { label: 'Network', subs: { DNS: 'DNS resolution', VPN: 'VPN tunnel / client', WIFI: 'Wireless access' } },
  IAM: { label: 'Identity & access', subs: { LOCK: 'Account lockout', MFA: 'MFA enrolment', ROLE: 'Missing role / entitlement' } },
  APP: { label: 'Application', subs: { CFG: 'Misconfiguration', BUG: 'Known defect', INT: 'Integration failure' } },
  EUC: { label: 'End-user device', subs: { OS: 'OS / patch', HW: 'Hardware fault', PRF: 'Profile corruption' } },
  INF: { label: 'Infrastructure', subs: { CAP: 'Capacity', SVC: 'Service down / restart', CRT: 'Certificate expiry' } },
  USR: { label: 'User / how-to', subs: { HOW: 'How-to guidance', DUP: 'Duplicate / no fault' } },
}

export const catLabel = (cause: string, sub: string) => {
  const r = ROOT_CAUSES[cause]
  return r ? `${r.label} › ${r.subs[sub] || sub}` : `${cause} › ${sub}`
}

export const SEED_CODES: { code: string; cause: string; sub: string; title: string; runbook: string; steps: string }[] = [
  { code: 'NET-VPN-01', cause: 'NET', sub: 'VPN', title: 'Reset VPN client profile and reissue certificate', runbook: 'RB-112 VPN client recovery', steps: '1. Confirm the user is on the latest VPN client.\n2. Remove the VPN profile and reboot.\n3. Reissue the machine certificate from the portal.\n4. Reconnect and confirm the tunnel stays up for 10 minutes.' },
  { code: 'NET-DNS-01', cause: 'NET', sub: 'DNS', title: 'Flush resolver cache, correct stale DNS record', runbook: 'RB-108 DNS stale record', steps: '1. ipconfig /flushdns on the client.\n2. nslookup the hostname and compare with the CMDB IP.\n3. If stale, raise a DNS change to correct the record.' },
  { code: 'IAM-LOCK-01', cause: 'IAM', sub: 'LOCK', title: 'Unlock AD account, clear cached credentials', runbook: 'RB-201 Account lockout', steps: '1. Verify identity with two factors.\n2. Unlock the account in AD.\n3. Clear saved credentials on phone and laptop (Credential Manager, mail apps).\n4. Ask the user to sign in once and confirm.' },
  { code: 'IAM-MFA-01', cause: 'IAM', sub: 'MFA', title: 'Re-enrol MFA factor after device change', runbook: 'RB-204 MFA re-enrolment', steps: '1. Verify identity.\n2. Remove the old authenticator factor.\n3. Send the enrolment link and stay on the call while the user scans the QR code.' },
  { code: 'IAM-ROLE-01', cause: 'IAM', sub: 'ROLE', title: 'Grant missing role through access request', runbook: 'RB-210 Entitlement gaps', steps: '1. Confirm the role the user needs and their manager.\n2. Raise the access request on their behalf.\n3. Transfer if approval sits with the application team.' },
  { code: 'APP-CFG-01', cause: 'APP', sub: 'CFG', title: 'Correct application config and restart app pool', runbook: 'RB-305 App config drift', steps: '1. Compare config with the last known-good version.\n2. Restore it and restart the app pool.\n3. Ask the user to retry the failing action.' },
  { code: 'APP-BUG-01', cause: 'APP', sub: 'BUG', title: 'Apply vendor workaround for known defect', runbook: 'RB-311 Known error database', steps: '1. Search the known error database for the symptom.\n2. Apply the documented workaround.\n3. Link the ticket to the problem record.' },
  { code: 'APP-INT-01', cause: 'APP', sub: 'INT', title: 'Replay failed integration messages', runbook: 'RB-320 Integration replay', steps: '1. Find the failed messages in the dead-letter queue.\n2. Replay them for the affected interface.\n3. Confirm the batch moves out of pending.' },
  { code: 'EUC-OS-01', cause: 'EUC', sub: 'OS', title: 'Roll back faulty patch and reboot', runbook: 'RB-402 Patch rollback', steps: '1. Check the device received this month\'s patch.\n2. Trigger the rollback from the device management console.\n3. Reboot and confirm the app launches.' },
  { code: 'EUC-PRF-01', cause: 'EUC', sub: 'PRF', title: 'Rebuild corrupted user profile', runbook: 'RB-410 Profile rebuild', steps: '1. Back up the user\'s desktop and favourites.\n2. Rename the profile folder and sign in again.\n3. Restore the backed-up files.' },
  { code: 'EUC-HW-01', cause: 'EUC', sub: 'HW', title: 'Replace faulty hardware via depot swap', runbook: 'RB-415 Hardware swap', steps: '1. Run hardware diagnostics.\n2. Raise a depot swap with the asset tag.\n3. Transfer to the field team for the exchange.' },
  { code: 'INF-SVC-01', cause: 'INF', sub: 'SVC', title: 'Restart failed service and confirm health checks', runbook: 'RB-501 Service restart', steps: '1. Confirm the service is down on the monitoring board.\n2. Restart it with the health-check gate.\n3. Post the all-clear in the major incident channel.' },
  { code: 'INF-CRT-01', cause: 'INF', sub: 'CRT', title: 'Renew and bind expired certificate', runbook: 'RB-520 Certificate renewal', steps: '1. Check the certificate expiry on the endpoint.\n2. Request the renewal and bind the new certificate.\n3. Clear the browser cache and retest.' },
  { code: 'USR-HOW-01', cause: 'USR', sub: 'HOW', title: 'Walk user through steps; share KB article', runbook: 'KB-0091 How-to library', steps: '1. Walk the user through the steps on a call.\n2. Send the KB article link.\n3. Resolve once the user confirms.' },
]

// What the simulator writes into ServiceNow. code = the code that usually fixes it (used to
// build realistic history, never shown to the model as the answer).
export const ISSUE_TEMPLATES = [
  { d: 'VPN disconnects every few minutes for remote user', app: 'GlobalConnect VPN', code: 'NET-VPN-01', cat: 'Network' },
  { d: 'Cannot resolve internal hostname for Payments Hub', app: 'Payments Hub', code: 'NET-DNS-01', cat: 'Network' },
  { d: 'Account locked after password change, cannot sign in', app: 'SSO Portal', code: 'IAM-LOCK-01', cat: 'Access' },
  { d: 'MFA prompt loops after phone replacement', app: 'SSO Portal', code: 'IAM-MFA-01', cat: 'Access' },
  { d: 'Missing approver role blocks invoice release', app: 'Finance ERP', code: 'IAM-ROLE-01', cat: 'Access' },
  { d: 'CRM returns error 500 on opportunity save', app: 'CRM', code: 'APP-CFG-01', cat: 'Software' },
  { d: 'Payment batch stuck in pending', app: 'Payments Hub', code: 'APP-INT-01', cat: 'Software' },
  { d: 'Timesheet page freezes on submit', app: 'HR Portal', code: 'APP-BUG-01', cat: 'Software' },
  { d: 'Outlook crashes on launch after monthly patch', app: 'Mail / Office', code: 'EUC-OS-01', cat: 'Hardware' },
  { d: 'Desktop profile resets on every login to virtual desktop', app: 'Virtual Desktop', code: 'EUC-PRF-01', cat: 'Hardware' },
  { d: 'Docking station not detecting external monitors', app: 'Laptop', code: 'EUC-HW-01', cat: 'Hardware' },
  { d: 'Virtual desktop sessions failing to launch, broker service down', app: 'Virtual Desktop', code: 'INF-SVC-01', cat: 'Infrastructure' },
  { d: 'Certificate warning on Payments Hub login page', app: 'Payments Hub', code: 'INF-CRT-01', cat: 'Infrastructure' },
  { d: 'How do I set up an out-of-office reply on mobile', app: 'Mail / Office', code: 'USR-HOW-01', cat: 'Inquiry' },
]
export const EERS_TEMPLATES = [
  { d: 'EERS: executive cannot join board call, audio device not detected', app: 'Meetings', code: 'EUC-HW-01', cat: 'Hardware' },
  { d: '#EERS VPN drops for senior leader travelling abroad', app: 'GlobalConnect VPN', code: 'NET-VPN-01', cat: 'Network' },
  { d: 'EERS: mailbox delegate access missing for executive assistant', app: 'Mail / Office', code: 'IAM-ROLE-01', cat: 'Access' },
]
export const P1_TEMPLATES = [
  { d: 'Payments Hub down for all users in region', app: 'Payments Hub', code: 'INF-SVC-01', cat: 'Infrastructure' },
  { d: 'SSO login failing for every user, error AADSTS50011', app: 'SSO Portal', code: 'INF-CRT-01', cat: 'Infrastructure' },
]

export const CALLERS = ['R. Mendoza', 'K. Alvarez', 'J. Tan', 'M. Rivera', 'L. Cruz', 'D. Santos', 'P. Villanueva', 'A. Ramos', 'C. Lim', 'S. Bautista']

// Fictional demo roster. Real names and IDs never go in this repo.
export const SEED_ROSTER: Person[] = [
  { id: 'AS10001', name: 'Andrea Santos', accessRole: 'Lead', duty: 'Analyst', shift: 'Early', inQueue: false },
  { id: 'PR10002', name: 'Paolo Reyes', accessRole: 'Analyst', duty: 'Main Proci', shift: 'Early', inQueue: true },
  { id: 'MG10003', name: 'Mika Garcia', accessRole: 'Analyst', duty: 'Proci Backup', shift: 'Early', inQueue: true },
  { id: 'JL10004', name: 'Jonas Lim', accessRole: 'Analyst', duty: 'Analyst', shift: 'Early', inQueue: true },
  { id: 'BT10005', name: 'Bea Torres', accessRole: 'Analyst', duty: 'Analyst', shift: 'Late', inQueue: true },
  { id: 'RD10006', name: 'Rafael Dizon', accessRole: 'Analyst', duty: 'Analyst', shift: 'Late', inQueue: true },
]
