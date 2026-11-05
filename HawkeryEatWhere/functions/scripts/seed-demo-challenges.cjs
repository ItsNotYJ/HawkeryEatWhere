const { Firestore } = require('@google-cloud/firestore')
const { GoogleAuth, UserRefreshClient } = require('google-auth-library')
const { CHALLENGES, parseChallenge } = require('../lib/src/features/trails/challengeSeed.js')

// Create missing catalogue entries only. Existing definitions and all user records remain untouched.
const projectId = process.argv[2]
const dryRun = process.argv.includes('--dry-run')
if (!projectId || !/^[a-z][a-z0-9-]+$/.test(projectId)) throw new Error('Pass the intended Firebase project ID.')

async function seed() {
  let auth
  if (!process.env.FIRESTORE_EMULATOR_HOST && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    // Reuse the developer Firebase CLI session without saving or printing its tokens.
    const { getGlobalDefaultAccount } = require('firebase-tools/lib/auth')
    const { clientId, clientSecret } = require('firebase-tools/lib/api')
    const account = getGlobalDefaultAccount()
    if (!account) throw new Error('Sign in with firebase login or configure trusted application credentials.')
    auth = new GoogleAuth({ authClient: new UserRefreshClient({
      clientId: clientId(), clientSecret: clientSecret(), refreshToken: account.tokens.refresh_token,
    }) })
  }
  const db = new Firestore({ projectId, ...(auth ? { auth } : {}) })
  const definitions = CHALLENGES.map(challenge => parseChallenge(challenge.id, challenge))
  if (new Set(definitions.map(challenge => challenge.id)).size !== definitions.length) throw new Error('Duplicate challenge IDs.')
  const created = await db.runTransaction(async tx => {
    const refs = definitions.map(challenge => db.collection('challenges').doc(challenge.id))
    const existing = await tx.getAll(...refs)
    const missing = definitions.filter((_, index) => !existing[index].exists)
    if (!dryRun) missing.forEach(challenge => tx.create(db.collection('challenges').doc(challenge.id), challenge))
    return missing.map(challenge => challenge.id)
  })
  console.log(`${dryRun ? 'Would create' : 'Created'} ${created.length} challenge definitions in ${projectId}.`)
  console.log(`Preserved ${definitions.length - created.length} existing definitions. No user progress was changed.`)
  if (created.length) console.log(created.join('\n'))
  await db.terminate()
}
seed().catch(error => { console.error(error.message); process.exitCode = 1 })
