// From Sim (github.com/simstudioai/sim, apps/sim/tools/ses/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { createConfigurationSetTool } from './create_configuration_set.ts'
import { createEmailIdentityTool } from './create_email_identity.ts'
import { createTemplateTool } from './create_template.ts'
import { deleteEmailIdentityTool } from './delete_email_identity.ts'
import { deleteSuppressedDestinationTool } from './delete_suppressed_destination.ts'
import { deleteTemplateTool } from './delete_template.ts'
import { getAccountTool } from './get_account.ts'
import { getEmailIdentityTool } from './get_email_identity.ts'
import { getSuppressedDestinationTool } from './get_suppressed_destination.ts'
import { getTemplateTool } from './get_template.ts'
import { listIdentitiesTool } from './list_identities.ts'
import { listSuppressedDestinationsTool } from './list_suppressed_destinations.ts'
import { listTemplatesTool } from './list_templates.ts'
import { putSuppressedDestinationTool } from './put_suppressed_destination.ts'
import { sendBulkEmailTool } from './send_bulk_email.ts'
import { sendCustomVerificationEmailTool } from './send_custom_verification_email.ts'
import { sendEmailTool } from './send_email.ts'
import { sendTemplatedEmailTool } from './send_templated_email.ts'
import { updateTemplateTool } from './update_template.ts'

export const sesSendEmailTool = sendEmailTool
export const sesSendTemplatedEmailTool = sendTemplatedEmailTool
export const sesSendBulkEmailTool = sendBulkEmailTool
export const sesListIdentitiesTool = listIdentitiesTool
export const sesGetAccountTool = getAccountTool
export const sesCreateTemplateTool = createTemplateTool
export const sesGetTemplateTool = getTemplateTool
export const sesListTemplatesTool = listTemplatesTool
export const sesDeleteTemplateTool = deleteTemplateTool
export const sesUpdateTemplateTool = updateTemplateTool
export const sesPutSuppressedDestinationTool = putSuppressedDestinationTool
export const sesDeleteSuppressedDestinationTool = deleteSuppressedDestinationTool
export const sesGetSuppressedDestinationTool = getSuppressedDestinationTool
export const sesListSuppressedDestinationsTool = listSuppressedDestinationsTool
export const sesCreateEmailIdentityTool = createEmailIdentityTool
export const sesDeleteEmailIdentityTool = deleteEmailIdentityTool
export const sesGetEmailIdentityTool = getEmailIdentityTool
export const sesCreateConfigurationSetTool = createConfigurationSetTool
export const sesSendCustomVerificationEmailTool = sendCustomVerificationEmailTool

export * from './types.ts'
