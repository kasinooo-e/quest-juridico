/**
 * Quest Jurídico — Módulo Global de Embaralhamento e Sorteio (sorteio.js)
 * -----------------------------------------------------------------------
 * Script global tradicional (sem import/export), compatível com execução
 * offline direta via file://.
 *
 * Depende opcionalmente de:
 * - BANCO_DE_PERGUNTAS (definido em perguntas.js)
 *
 * Expõe no escopo global:
 * - window.SorteioJuridico: API completa de embaralhamento, filtragem, sorteio e reset por área
 * - window.resetarHistoricoArea(nomeArea, opcoes): atalho global para limpar o histórico de uma área específica
 */

(function (globalScope) {
  "use strict";

  const STORAGE_KEY_PADRAO = "quest_juridico_cartas_sorteadas_v1";

  // Callback opcional registrado pelo app.js para sincronizar estado em memória e contadores na UI
  let sincronizadorApp = null;

  /**
   * Normaliza texto para comparações de filtro (ignora espaços extras e maiúsculas/minúsculas).
   */
  function normalizarTexto(valor) {
    return typeof valor === "string" ? valor.trim().toLowerCase() : "";
  }

  /**
   * Obtém o banco de perguntas informado ou o global BANCO_DE_PERGUNTAS.
   */
  function obterBanco(bancoCustomizado) {
    if (Array.isArray(bancoCustomizado)) {
      return bancoCustomizado;
    }
    if (
      typeof BANCO_DE_PERGUNTAS !== "undefined" &&
      Array.isArray(BANCO_DE_PERGUNTAS)
    ) {
      return BANCO_DE_PERGUNTAS;
    }
    return [];
  }

  /**
   * Converte Set ou Array de IDs sorteados em um Set seguro.
   */
  function normalizarSorteadas(cartasSorteadas) {
    if (cartasSorteadas instanceof Set) {
      return cartasSorteadas;
    }
    if (Array.isArray(cartasSorteadas)) {
      return new Set(cartasSorteadas);
    }
    return new Set();
  }

  /**
   * 1. Embaralhamento Fisher-Yates (Durstenfeld) imutável.
   *    Retorna uma nova cópia embaralhada sem alterar o array original.
   *
   * @param {Array} lista - Array original (ex.: BANCO_DE_PERGUNTAS ou subconjunto filtrado)
   * @returns {Array} Nova cópia embaralhada
   */
  function embaralharFisherYates(lista) {
    if (!Array.isArray(lista)) {
      return [];
    }

    const copia = lista.slice();
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = copia[i];
      copia[i] = copia[j];
      copia[j] = temp;
    }
    return copia;
  }

  /**
   * Filtra cartas por area, subtema, dificuldade e flag oab (true/false),
   * sem modificar o banco original.
   *
   * @param {Object} [filtros]
   * @param {string} [filtros.area]
   * @param {string} [filtros.subtema]
   * @param {string} [filtros.dificuldade]
   * @param {boolean} [filtros.oab]
   * @param {Array} [filtros.banco]
   * @returns {Array} Cartas que atendem aos critérios
   */
  function filtrarCartas(filtros) {
    const opts = filtros || {};
    const banco = obterBanco(opts.banco);

    const filtroArea = normalizarTexto(opts.area);
    const filtroSubtema = normalizarTexto(opts.subtema);
    const filtroDificuldade = normalizarTexto(opts.dificuldade);
    const filtrarPorOab = typeof opts.oab === "boolean";

    return banco.filter(function (carta) {
      if (!carta || typeof carta !== "object") return false;

      if (filtroArea && normalizarTexto(carta.area) !== filtroArea) {
        return false;
      }

      if (filtroSubtema && normalizarTexto(carta.subtema) !== filtroSubtema) {
        return false;
      }

      if (
        filtroDificuldade &&
        normalizarTexto(carta.dificuldade) !== filtroDificuldade
      ) {
        return false;
      }

      if (filtrarPorOab && carta.oab !== opts.oab) {
        return false;
      }

      return true;
    });
  }

  /**
   * Identifica o último ID sorteado pertencente ao conjunto reciclado,
   * aproveitando a ordem de inserção preservada pelo Set/Array de histórico.
   */
  function obterUltimoIdDoGrupo(sorteadasSet, grupoCartas) {
    if (!grupoCartas || grupoCartas.length === 0) return null;

    const idsGrupo = new Set(
      grupoCartas.map(function (c) {
        return c.id;
      })
    );

    const ordemHistorico = Array.from(sorteadasSet);
    for (let i = ordemHistorico.length - 1; i >= 0; i--) {
      if (idsGrupo.has(ordemHistorico[i])) {
        return ordemHistorico[i];
      }
    }
    return null;
  }

  /**
   * 2. Filtra e sorteia cartas utilizando Fisher-Yates.
   *    Prioriza cartas ainda não presentes em cartasSorteadas e, quando acabam
   *    as inéditas daquele filtro, recicla as cartas já sorteadas do mesmo filtro
   *    evitando repetir imediatamente a última carta sorteada.
   *
   * @param {Object} [opcoes]
   * @param {string} [opcoes.area] - Filtra por área
   * @param {string} [opcoes.subtema] - Filtra por subtema
   * @param {string} [opcoes.dificuldade] - Filtra por dificuldade
   * @param {boolean} [opcoes.oab] - Filtra por flag oab (true ou false)
   * @param {number} [opcoes.quantidade=1] - Quantidade de cartas a sortear
   * @param {Set|Array} [opcoes.cartasSorteadas] - IDs já sorteados (ex.: estado.cartasSorteadas)
   * @param {string} [opcoes.evitarId] - ID específico a evitar na primeira posição ao reciclar
   * @param {boolean} [opcoes.reciclarQuandoEsgotar=true] - Se true, recicla cartas já sorteadas quando as inéditas acabarem
   * @param {Array} [opcoes.banco] - Array alternativo de perguntas (padrão: BANCO_DE_PERGUNTAS)
   * @returns {Object} Resultado do sorteio:
   *   {
   *     cartas: Array,          // Cartas sorteadas (até o limite de quantidade e de elegíveis)
   *     reciclou: boolean,      // Indica se houve reciclagem de cartas já sorteadas
   *     idsReciclados: Array,   // IDs do filtro que foram reciclados (útil para limpar o ciclo no Set)
   *     totalElegiveis: number, // Total de cartas no filtro
   *     totalIneditas: number   // Total de inéditas disponíveis antes do sorteio
   *   }
   */
  function sortearCartas(opcoes) {
    const opts = opcoes || {};
    const quantidadeBruta = Number(opts.quantidade);
    const quantidade =
      Number.isFinite(quantidadeBruta) && quantidadeBruta > 0
        ? Math.floor(quantidadeBruta)
        : 1;
    const reciclarQuandoEsgotar = opts.reciclarQuandoEsgotar !== false;

    const elegiveis = filtrarCartas(opts);
    if (elegiveis.length === 0) {
      return {
        cartas: [],
        reciclou: false,
        idsReciclados: [],
        totalElegiveis: 0,
        totalIneditas: 0
      };
    }

    const sorteadasSet = normalizarSorteadas(opts.cartasSorteadas);
    const ineditas = [];
    const jaSorteadas = [];

    for (let i = 0; i < elegiveis.length; i++) {
      const carta = elegiveis[i];
      if (sorteadasSet.has(carta.id)) {
        jaSorteadas.push(carta);
      } else {
        ineditas.push(carta);
      }
    }

    // Prioriza cartas inéditas embaralhadas com Fisher-Yates
    const ineditasEmbaralhadas = embaralharFisherYates(ineditas);
    const selecionadas = ineditasEmbaralhadas.slice(0, quantidade);

    let reciclou = false;
    let idsReciclados = [];

    // Se acabarem as inéditas para atingir a quantidade solicitada, recicla as já sorteadas daquele filtro
    if (
      selecionadas.length < quantidade &&
      reciclarQuandoEsgotar &&
      jaSorteadas.length > 0
    ) {
      reciclou = true;
      idsReciclados = jaSorteadas.map(function (c) {
        return c.id;
      });

      const faltantes = quantidade - selecionadas.length;
      const recicladasEmbaralhadas = embaralharFisherYates(jaSorteadas);

      // Evita repetir imediatamente a última carta sorteada quando o ciclo recicla
      const idEvitar =
        typeof opts.evitarId === "string" && opts.evitarId.trim() !== ""
          ? opts.evitarId
          : obterUltimoIdDoGrupo(sorteadasSet, jaSorteadas);

      if (
        recicladasEmbaralhadas.length > 1 &&
        idEvitar &&
        recicladasEmbaralhadas[0].id === idEvitar
      ) {
        const posTroca =
          1 + Math.floor(Math.random() * (recicladasEmbaralhadas.length - 1));
        const temp = recicladasEmbaralhadas[0];
        recicladasEmbaralhadas[0] = recicladasEmbaralhadas[posTroca];
        recicladasEmbaralhadas[posTroca] = temp;
      }

      const extras = recicladasEmbaralhadas.slice(0, faltantes);

      for (let k = 0; k < extras.length; k++) {
        selecionadas.push(extras[k]);
      }
    }

    return {
      cartas: selecionadas,
      reciclou: reciclou,
      idsReciclados: idsReciclados,
      totalElegiveis: elegiveis.length,
      totalIneditas: ineditas.length
    };
  }

  /**
   * 4. Reseta o histórico de cartas sorteadas apenas de uma área específica,
   *    removendo exclusivamente os IDs pertencentes àquela área da chave
   *    quest_juridico_cartas_sorteadas_v1 no localStorage.
   *
   * @param {string} nomeArea - Nome da área a ser resetada (ex.: "Direito Penal")
   * @param {Object} [opcoes]
   * @param {string} [opcoes.storageKey] - Chave do localStorage (padrão: quest_juridico_cartas_sorteadas_v1)
   * @param {boolean} [opcoes.oab] - Opcional: restringe o reset apenas a oab === true ou oab === false daquela área
   * @param {Set} [opcoes.cartasSorteadas] - Opcional: Set em memória para atualizar diretamente
   * @param {Array} [opcoes.banco] - Opcional: banco alternativo
   * @returns {Object} Resumo da operação { area, removidos, totalRestanteNoHistorico }
   */
  function resetarHistoricoArea(nomeArea, opcoes) {
    const opts = opcoes || {};
    const areaAlvo = normalizarTexto(nomeArea);
    const storageKey =
      typeof opts.storageKey === "string" && opts.storageKey.trim() !== ""
        ? opts.storageKey
        : STORAGE_KEY_PADRAO;

    if (!areaAlvo) {
      return {
        area: "",
        removidos: [],
        totalRestanteNoHistorico: 0
      };
    }

    // Identifica todos os IDs da área solicitada no banco
    const cartasDaArea = filtrarCartas({
      area: nomeArea,
      oab: typeof opts.oab === "boolean" ? opts.oab : undefined,
      banco: opts.banco
    });

    const idsDaArea = new Set(
      cartasDaArea.map(function (carta) {
        return carta.id;
      })
    );

    // Lê os IDs atualmente salvos no localStorage
    let idsSalvos = [];
    try {
      const bruto = globalScope.localStorage.getItem(storageKey);
      if (bruto) {
        const parsed = JSON.parse(bruto);
        if (Array.isArray(parsed)) {
          idsSalvos = parsed;
        }
      }
    } catch (erro) {
      console.warn("Não foi possível ler o localStorage ao resetar área:", erro);
    }

    const removidos = [];
    const restantes = [];

    for (let i = 0; i < idsSalvos.length; i++) {
      const id = idsSalvos[i];
      if (idsDaArea.has(id)) {
        removidos.push(id);
      } else {
        restantes.push(id);
      }
    }

    // Persiste apenas os IDs das demais áreas na mesma chave do localStorage
    try {
      if (restantes.length === 0) {
        globalScope.localStorage.removeItem(storageKey);
      } else {
        globalScope.localStorage.setItem(storageKey, JSON.stringify(restantes));
      }
    } catch (erro) {
      console.warn("Não foi possível atualizar o localStorage ao resetar área:", erro);
    }

    // Atualiza Set passado explicitamente, se houver
    if (opts.cartasSorteadas instanceof Set) {
      idsDaArea.forEach(function (id) {
        opts.cartasSorteadas.delete(id);
      });
    }

    // Sincroniza o estado em memória e os contadores do app.js, se registrado
    if (typeof sincronizadorApp === "function") {
      sincronizadorApp(idsDaArea);
    }

    return {
      area: nomeArea,
      removidos: removidos,
      totalRestanteNoHistorico: restantes.length
    };
  }

  /**
   * Permite ao app.js registrar um callback para manter estado.cartasSorteadas
   * e os contadores da tela sempre sincronizados quando resetarHistoricoArea for chamada.
   */
  function registrarSincronizador(callback) {
    sincronizadorApp = typeof callback === "function" ? callback : null;
  }

  const API = {
    STORAGE_KEY: STORAGE_KEY_PADRAO,
    embaralharFisherYates: embaralharFisherYates,
    filtrarCartas: filtrarCartas,
    sortearCartas: sortearCartas,
    resetarHistoricoArea: resetarHistoricoArea,
    registrarSincronizador: registrarSincronizador
  };

  // Exportação global tradicional (sem ES Modules)
  globalScope.SorteioJuridico = API;
  globalScope.resetarHistoricoArea = resetarHistoricoArea;
})(window);
