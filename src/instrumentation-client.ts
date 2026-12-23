// Runs in the browser before any of the app's own code (Next.js loads it ahead
// of the app). Both wrappers must be in place before the first storage read
// and the first request:
//   • storage — values in localStorage / sessionStorage are kept sealed;
//   • requests — JSON bodies leave sealed and JSON replies arrive sealed.
import { installStorageEncryption } from "@/lib/storageEncryption"
import { installPayloadEncryption } from "@/lib/payloadEncryption"
import { installStudentView } from "@/lib/studentView"

installStorageEncryption()
// Reads the sealed storage; marks this tab before its first request.
installStudentView()
installPayloadEncryption()
