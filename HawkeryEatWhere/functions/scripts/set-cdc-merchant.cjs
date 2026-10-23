const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')

// Run with trusted application default credentials. Never create an admin account or accept a client selected email.
const projectId = process.argv[2]
if (!projectId || !/^[a-z0-9-]+$/.test(projectId)) throw new Error('Pass the intended Firebase project ID.')
initializeApp({ projectId })
async function grant() {
  const user = await getAuth().getUserByEmail('admin@email.com')
  if (user.disabled) throw new Error('The admin account is disabled.')
  await getAuth().setCustomUserClaims(user.uid, { ...user.customClaims, cdcMerchant: true })
  console.log('Merchant access granted to the existing admin account. Sign out and sign in again.')
}
grant().catch(error => { console.error(error.message); process.exitCode = 1 })
