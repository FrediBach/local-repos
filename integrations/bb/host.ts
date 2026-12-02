// Runs in a bb host worker on the machine that owns the environment, so the
// Local Repos helper is reached over that machine's loopback interface.
import { experimental_defineHostEntry } from '@get-bb/plugin-sdk/host'
import { hostContract } from './contract.js'
import { detectHelper } from './host/detect.js'
import { connectionView, disposeSessions, projectView } from './host/view.js'

export default experimental_defineHostEntry({
  contract: hostContract,
  handlers: {
    detect: ({ helperUrl }) => detectHelper(helperUrl),
    projectView: ({ helperUrl, credentialFile, path }) => projectView(helperUrl, credentialFile, path),
    connection: ({ helperUrl, credentialFile }) => connectionView(helperUrl, credentialFile),
  },
  dispose: () => { disposeSessions() },
})
