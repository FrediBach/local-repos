// Runs in a bb host worker on the machine that owns the environment, so the
// Local Repos helper is reached over that machine's loopback interface.
import { experimental_defineHostEntry } from '@get-bb/plugin-sdk/host'
import { hostContract } from './contract.js'
import { detectHelper } from './host/detect.js'
import { callTool, connectionView, disposeSessions, previewImage, projectView } from './host/view.js'

export default experimental_defineHostEntry({
  contract: hostContract,
  handlers: {
    detect: ({ helperUrl }) => detectHelper(helperUrl),
    projectView: ({ helperUrl, credentialFile, path }) => projectView(helperUrl, credentialFile, path),
    connection: ({ helperUrl, credentialFile }) => connectionView(helperUrl, credentialFile),
    tool: ({ helperUrl, credentialFile, name, args }) => callTool(helperUrl, credentialFile, name, args),
    preview: ({ helperUrl, credentialFile, projectId }) => previewImage(helperUrl, credentialFile, projectId),
  },
  dispose: () => { disposeSessions() },
})
