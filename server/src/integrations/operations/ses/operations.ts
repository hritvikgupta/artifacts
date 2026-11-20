// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/ses/operations.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { SESv2Client, SuppressionListReason } from '@aws-sdk/client-sesv2'
import type { AwsSesCreateConfigurationSetBody } from '../../contracts/aws/ses-create-configuration-set.ts'
import type { AwsSesCreateEmailIdentityBody } from '../../contracts/aws/ses-create-email-identity.ts'
import type { AwsSesCreateTemplateBody } from '../../contracts/aws/ses-create-template.ts'
import type { AwsSesDeleteEmailIdentityBody } from '../../contracts/aws/ses-delete-email-identity.ts'
import type { AwsSesDeleteSuppressedDestinationBody } from '../../contracts/aws/ses-delete-suppressed-destination.ts'
import type { AwsSesDeleteTemplateBody } from '../../contracts/aws/ses-delete-template.ts'
import type { AwsSesGetAccountBody } from '../../contracts/aws/ses-get-account.ts'
import type { AwsSesGetEmailIdentityBody } from '../../contracts/aws/ses-get-email-identity.ts'
import type { AwsSesGetSuppressedDestinationBody } from '../../contracts/aws/ses-get-suppressed-destination.ts'
import type { AwsSesGetTemplateBody } from '../../contracts/aws/ses-get-template.ts'
import type { AwsSesListIdentitiesBody } from '../../contracts/aws/ses-list-identities.ts'
import type { AwsSesListSuppressedDestinationsBody } from '../../contracts/aws/ses-list-suppressed-destinations.ts'
import type { AwsSesListTemplatesBody } from '../../contracts/aws/ses-list-templates.ts'
import type { AwsSesPutSuppressedDestinationBody } from '../../contracts/aws/ses-put-suppressed-destination.ts'
import type { AwsSesSendBulkEmailBody } from '../../contracts/aws/ses-send-bulk-email.ts'
import type { AwsSesSendCustomVerificationEmailBody } from '../../contracts/aws/ses-send-custom-verification-email.ts'
import type { AwsSesSendEmailBody } from '../../contracts/aws/ses-send-email.ts'
import type { AwsSesSendTemplatedEmailBody } from '../../contracts/aws/ses-send-templated-email.ts'
import type { AwsSesUpdateTemplateBody } from '../../contracts/aws/ses-update-template.ts'
import {
  createConfigurationSet,
  createEmailIdentity,
  createSESClient,
  createTemplate,
  deleteEmailIdentity,
  deleteSuppressedDestination,
  deleteTemplate,
  getAccount,
  getEmailIdentity,
  getSuppressedDestination,
  getTemplate,
  listIdentities,
  listSuppressedDestinations,
  listTemplates,
  parseBulkEmailDestinations,
  putSuppressedDestination,
  sendBulkEmail,
  sendCustomVerificationEmail,
  sendEmail,
  sendTemplatedEmail,
  updateTemplate,
} from './client.ts'
import type { SESConnectionConfig } from '../../tools/ses/types.ts'

const VALID_SUPPRESSION_REASONS: SuppressionListReason[] = ['BOUNCE', 'COMPLAINT']

export class SesOperationInputError extends Error {}

async function withSesClient<T>(
  input: SESConnectionConfig,
  execute: (client: SESv2Client) => Promise<T>
): Promise<T> {
  const client = createSESClient(input)
  try {
    return await execute(client)
  } finally {
    client.destroy()
  }
}

function splitEmailAddresses(value?: string | null): string[] | null {
  if (!value) return null
  return value
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean)
}

export function executeSesSendEmail(input: AwsSesSendEmailBody, signal?: AbortSignal) {
  return withSesClient(input, (client) =>
    sendEmail(
      client,
      {
        fromAddress: input.fromAddress,
        toAddresses: splitEmailAddresses(input.toAddresses) ?? [],
        subject: input.subject,
        bodyText: input.bodyText,
        bodyHtml: input.bodyHtml,
        ccAddresses: splitEmailAddresses(input.ccAddresses),
        bccAddresses: splitEmailAddresses(input.bccAddresses),
        replyToAddresses: splitEmailAddresses(input.replyToAddresses),
        configurationSetName: input.configurationSetName,
        fromName: input.fromName,
        emailTags: input.emailTags,
      },
      signal
    )
  )
}

export function executeSesSendTemplatedEmail(
  input: AwsSesSendTemplatedEmailBody,
  signal?: AbortSignal
) {
  return withSesClient(input, (client) =>
    sendTemplatedEmail(
      client,
      {
        fromAddress: input.fromAddress,
        toAddresses: splitEmailAddresses(input.toAddresses) ?? [],
        templateName: input.templateName,
        templateData: input.templateData,
        ccAddresses: splitEmailAddresses(input.ccAddresses),
        bccAddresses: splitEmailAddresses(input.bccAddresses),
        replyToAddresses: splitEmailAddresses(input.replyToAddresses),
        configurationSetName: input.configurationSetName,
        fromName: input.fromName,
        emailTags: input.emailTags,
      },
      signal
    )
  )
}

export function executeSesSendBulkEmail(input: AwsSesSendBulkEmailBody, signal?: AbortSignal) {
  let destinations: ReturnType<typeof parseBulkEmailDestinations>
  try {
    destinations = parseBulkEmailDestinations(input.destinations)
  } catch {
    throw new SesOperationInputError(
      'destinations must be a valid JSON array of destination objects'
    )
  }

  return withSesClient(input, (client) =>
    sendBulkEmail(
      client,
      {
        fromAddress: input.fromAddress,
        templateName: input.templateName,
        destinations,
        defaultTemplateData: input.defaultTemplateData,
        configurationSetName: input.configurationSetName,
        replyToAddresses: splitEmailAddresses(input.replyToAddresses),
        fromName: input.fromName,
        emailTags: input.emailTags,
      },
      signal
    )
  )
}

export function executeSesListIdentities(input: AwsSesListIdentitiesBody, signal?: AbortSignal) {
  return withSesClient(input, (client) =>
    listIdentities(client, { pageSize: input.pageSize, nextToken: input.nextToken }, signal)
  )
}

export function executeSesGetAccount(input: AwsSesGetAccountBody, signal?: AbortSignal) {
  return withSesClient(input, (client) => getAccount(client, signal))
}

export function executeSesCreateTemplate(input: AwsSesCreateTemplateBody, signal?: AbortSignal) {
  return withSesClient(input, (client) =>
    createTemplate(
      client,
      {
        templateName: input.templateName,
        subjectPart: input.subjectPart,
        textPart: input.textPart,
        htmlPart: input.htmlPart,
      },
      signal
    )
  )
}

export function executeSesGetTemplate(input: AwsSesGetTemplateBody, signal?: AbortSignal) {
  return withSesClient(input, (client) => getTemplate(client, input.templateName, signal))
}

export function executeSesListTemplates(input: AwsSesListTemplatesBody, signal?: AbortSignal) {
  return withSesClient(input, (client) =>
    listTemplates(client, { pageSize: input.pageSize, nextToken: input.nextToken }, signal)
  )
}

export function executeSesDeleteTemplate(input: AwsSesDeleteTemplateBody, signal?: AbortSignal) {
  return withSesClient(input, (client) => deleteTemplate(client, input.templateName, signal))
}

export function executeSesUpdateTemplate(input: AwsSesUpdateTemplateBody, signal?: AbortSignal) {
  return withSesClient(input, (client) =>
    updateTemplate(
      client,
      {
        templateName: input.templateName,
        subjectPart: input.subjectPart,
        textPart: input.textPart,
        htmlPart: input.htmlPart,
      },
      signal
    )
  )
}

export function executeSesPutSuppressedDestination(
  input: AwsSesPutSuppressedDestinationBody,
  signal?: AbortSignal
) {
  return withSesClient(input, (client) =>
    putSuppressedDestination(
      client,
      { emailAddress: input.emailAddress, reason: input.reason },
      signal
    )
  )
}

export function executeSesDeleteSuppressedDestination(
  input: AwsSesDeleteSuppressedDestinationBody,
  signal?: AbortSignal
) {
  return withSesClient(input, (client) =>
    deleteSuppressedDestination(client, input.emailAddress, signal)
  )
}

export function executeSesGetSuppressedDestination(
  input: AwsSesGetSuppressedDestinationBody,
  signal?: AbortSignal
) {
  return withSesClient(input, (client) =>
    getSuppressedDestination(client, input.emailAddress, signal)
  )
}

export function executeSesListSuppressedDestinations(
  input: AwsSesListSuppressedDestinationsBody,
  signal?: AbortSignal
) {
  let reasons: SuppressionListReason[] | null = null
  if (input.reasons) {
    const candidates = input.reasons
      .split(',')
      .map((reason) => reason.trim())
      .filter(Boolean)
    const invalid = candidates.filter(
      (reason) => !VALID_SUPPRESSION_REASONS.includes(reason as SuppressionListReason)
    )
    if (invalid.length > 0) {
      throw new SesOperationInputError(
        `Invalid suppression reason(s): ${invalid.join(', ')}. Must be one of: ${VALID_SUPPRESSION_REASONS.join(', ')}`
      )
    }
    reasons = candidates as SuppressionListReason[]
  }

  return withSesClient(input, (client) =>
    listSuppressedDestinations(
      client,
      {
        reasons,
        startDate: input.startDate ? new Date(input.startDate) : null,
        endDate: input.endDate ? new Date(input.endDate) : null,
        pageSize: input.pageSize,
        nextToken: input.nextToken,
      },
      signal
    )
  )
}

export function executeSesCreateEmailIdentity(
  input: AwsSesCreateEmailIdentityBody,
  signal?: AbortSignal
) {
  return withSesClient(input, (client) =>
    createEmailIdentity(
      client,
      {
        emailIdentity: input.emailIdentity,
        dkimSigningAttributes: input.dkimSigningAttributes,
        tags: input.tags,
        configurationSetName: input.configurationSetName,
      },
      signal
    )
  )
}

export function executeSesDeleteEmailIdentity(
  input: AwsSesDeleteEmailIdentityBody,
  signal?: AbortSignal
) {
  return withSesClient(input, (client) => deleteEmailIdentity(client, input.emailIdentity, signal))
}

export function executeSesGetEmailIdentity(
  input: AwsSesGetEmailIdentityBody,
  signal?: AbortSignal
) {
  return withSesClient(input, (client) => getEmailIdentity(client, input.emailIdentity, signal))
}

export function executeSesCreateConfigurationSet(
  input: AwsSesCreateConfigurationSetBody,
  signal?: AbortSignal
) {
  const suppressedReasons = input.suppressedReasons
    ? (input.suppressedReasons
        .split(',')
        .map((reason) => reason.trim())
        .filter(Boolean) as SuppressionListReason[])
    : null

  return withSesClient(input, (client) =>
    createConfigurationSet(
      client,
      {
        configurationSetName: input.configurationSetName,
        customRedirectDomain: input.customRedirectDomain,
        httpsPolicy: input.httpsPolicy,
        tlsPolicy: input.tlsPolicy,
        sendingPoolName: input.sendingPoolName,
        reputationMetricsEnabled: input.reputationMetricsEnabled,
        sendingEnabled: input.sendingEnabled,
        suppressedReasons,
        tags: input.tags,
      },
      signal
    )
  )
}

export function executeSesSendCustomVerificationEmail(
  input: AwsSesSendCustomVerificationEmailBody,
  signal?: AbortSignal
) {
  return withSesClient(input, (client) =>
    sendCustomVerificationEmail(
      client,
      {
        emailAddress: input.emailAddress,
        templateName: input.templateName,
        configurationSetName: input.configurationSetName,
      },
      signal
    )
  )
}
