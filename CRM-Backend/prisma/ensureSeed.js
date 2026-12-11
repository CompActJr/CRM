import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

const SeedConfig = {
  adminEmail: 'admin@empresa.com',
  adminSenha: '123456',
}

import { EtapasFunilDefault as EtapasFunil } from '../src/config/constants.js'

const MotivosPerda = ['Preço alto', 'Sem orçamento', 'Sem resposta do cliente', 'Prazo não atendido']

const CargosDefault = [
  'Administrador',
  'Vendedor',
]

const normalizeNichoKey = (value = '') =>
  String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

async function syncLegadoNichosEContatos() {
  const leads = await prisma.lead.findMany({
    select: {
      id: true,
      nome: true,
      email: true,
      telefone: true,
      nicho: true,
      nichoId: true,
      _count: { select: { contatos: true } },
    },
  })

  for (const lead of leads) {
    if (!lead.nichoId && lead.nicho && lead.nicho.trim()) {
      const nomeLimpo = lead.nicho.trim()
      const nomeNormalizado = normalizeNichoKey(nomeLimpo)
      if (nomeNormalizado) {
        const nicho = await prisma.nicho.upsert({
          where: { nomeNormalizado },
          update: {},
          create: {
            nome: nomeLimpo,
            nomeNormalizado,
            ativo: true,
          },
        })
        await prisma.lead.update({
          where: { id: lead.id },
          data: { nichoId: nicho.id, nicho: nicho.nome },
        })
      }
    }

    if (lead._count.contatos === 0 && lead.nome?.trim()) {
      await prisma.leadContato.create({
        data: {
          leadId: lead.id,
          nome: lead.nome.trim(),
          email: lead.email?.trim() || null,
          principal: true,
          ...(lead.telefone?.trim()
            ? {
                canais: {
                  create: {
                    tipo: 'WhatsApp',
                    valor: lead.telefone.trim(),
                    principal: true,
                  },
                },
              }
            : {}),
        },
      })
    }
  }
}

async function main() {
  // Sincroniza/Upsert das etapas do funil com segurança
  for (const etapa of EtapasFunil) {
    const existingByName = await prisma.etapaFunil.findFirst({ where: { nome: etapa.nome } })
    const existingByOrdem = await prisma.etapaFunil.findFirst({ where: { ordem: etapa.ordem } })

    if (existingByName) {
      await prisma.etapaFunil.update({
        where: { id: existingByName.id },
        data: { ordem: etapa.ordem },
      })
    } else if (existingByOrdem) {
      await prisma.etapaFunil.update({
        where: { id: existingByOrdem.id },
        data: { nome: etapa.nome },
      })
    } else {
      await prisma.etapaFunil.create({ data: etapa })
    }
  }

  await syncLegadoNichosEContatos()

  const usuarioCount = await prisma.usuario.count()
  if (usuarioCount > 0) {
    console.log('Banco já inicializado — etapas sincronizadas.')
    return
  }

  const senhaHash = await bcrypt.hash(SeedConfig.adminSenha, 10)

  await prisma.motivoPerda.createMany({
    data: MotivosPerda.map((nome) => ({ nome })),
  })

  await prisma.cargo.createMany({
    data: CargosDefault.map((nome) => ({ nome })),
  })

  await prisma.usuario.create({
    data: {
      nome: 'Administrador',
      email: SeedConfig.adminEmail,
      cargo: 'Administrador',
      senha: senhaHash,
      perfilAcesso: 'Administrador',
    },
  })

  console.log('Seed inicial concluído.')
  console.log(`Admin: ${SeedConfig.adminEmail} / ${SeedConfig.adminSenha}`)
}

main()
  .catch((error) => {
    console.error('Falha no seed inicial:', error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
