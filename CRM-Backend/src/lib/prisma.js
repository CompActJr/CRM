import { PrismaClient } from '@prisma/client'

const getRuntimeDatabaseUrl = () => {
  if (!process.env.DATABASE_URL) return null

  try {
    const databaseUrl = new URL(process.env.DATABASE_URL)
    const desiredLimit = Number(process.env.PRISMA_CONNECTION_LIMIT || 10)
    const currentLimit = Number(databaseUrl.searchParams.get('connection_limit'))

    if (!Number.isInteger(currentLimit) && Number.isInteger(desiredLimit) && desiredLimit > 0) {
      databaseUrl.searchParams.set('connection_limit', String(desiredLimit))
    }

    return databaseUrl.toString()
  } catch {
    return process.env.DATABASE_URL
  }
}

const runtimeDatabaseUrl = getRuntimeDatabaseUrl()
const prisma = new PrismaClient(
  runtimeDatabaseUrl
    ? { datasources: { db: { url: runtimeDatabaseUrl } } }
    : {}
)

export default prisma
