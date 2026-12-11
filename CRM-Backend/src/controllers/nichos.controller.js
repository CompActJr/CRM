import * as nichosService from '../services/nichos.service.js'

export const list = async (request, response, next) => {
  try {
    const nichos = await nichosService.listNichos(request.query)
    response.json(nichos)
  } catch (error) {
    next(error)
  }
}

export const getById = async (request, response, next) => {
  try {
    const nicho = await nichosService.getNichoById(request.params.id)
    response.json(nicho)
  } catch (error) {
    next(error)
  }
}

export const create = async (request, response, next) => {
  try {
    const nicho = await nichosService.createNicho(request.body)
    response.status(201).json(nicho)
  } catch (error) {
    next(error)
  }
}

export const update = async (request, response, next) => {
  try {
    const nicho = await nichosService.updateNicho(request.params.id, request.body)
    response.json(nicho)
  } catch (error) {
    next(error)
  }
}

export const remove = async (request, response, next) => {
  try {
    await nichosService.deleteNicho(request.params.id)
    response.status(204).send()
  } catch (error) {
    next(error)
  }
}

