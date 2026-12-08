/**
 * Quest Jurídico — Lógica Principal do Aplicativo
 * -------------------------------------------------------------
 * Responsável por:
 * - Renderização do painel de áreas e contadores de cartas restantes
 * - Controle de repetição persistido em localStorage
 * - Sorteio de cartas por área (oab === false) e Casa Especial OAB (oab === true)
 * - Dado virtual (1 a 6) com animação de rolagem
 * - Exibição da carta, alternativas OAB, cronômetro (30s/45s/60s) e revelação do gabarito
 */

(function () {
  "use strict";

  // =========================================================================
  // 1. CONFIGURAÇÕES E CONSTANTES
  // =========================================================================
  const STORAGE_KEY = "quest_juridico_cartas_sorteadas_v1";

  /** Configuração oficial das 6 áreas do tabuleiro e suas cores */
  const AREAS_CONFIG = [
    {
      nome: "Direito Constitucional",
      sigla: "CONST",
      cor: "#2e7d32",
      textoEscuro: false
    },
    {
      nome: "Direito Civil e Empresarial",
      sigla: "CIVIL",
      cor: "#1565c0",
      textoEscuro: false
    },
    {
      nome: "Direito Penal",
      sigla: "PENAL",
      cor: "#c62828",
      textoEscuro: false
    },
    {
      nome: "Direito Processual",
      sigla: "PROC",
      cor: "#f9a825",
      textoEscuro: true // Texto escuro para garantir alto contraste no amarelo/ouro
    },
    {
      nome: "Direito do Trabalho e Previdenciário",
      sigla: "TRAB",
      cor: "#ef6c00",
      textoEscuro: false
    },
    {
      nome: "Direito Administrativo e Tributário",
      sigla: "ADM",
      cor: "#6a1b9a",
      textoEscuro: false
    }
  ];

  // Garante acesso seguro ao banco global definido em perguntas.js
  const bancoPerguntas =
    typeof BANCO_DE_PERGUNTAS !== "undefined" && Array.isArray(BANCO_DE_PERGUNTAS)
      ? BANCO_DE_PERGUNTAS
      : [];

  // =========================================================================
  // 2. ESTADO DA APLICAÇÃO
  // =========================================================================
  const estado = {
    cartasSorteadas: new Set(),
    cartaAtual: null,
    dadoRolando: false,
    timer: {
      duracaoSelecionada: 45,
      segundosRestantes: 45,
      rodando: false,
      intervalId: null,
      fimTimestamp: null
    }
  };

  // =========================================================================
  // 3. REFERÊNCIAS DO DOM
  // =========================================================================
  const dom = {
    // Cabeçalho e alertas
    contadorTotal: document.getElementById("contador-total"),
    alertaBanner: document.getElementById("alerta-baralho"),
    alertaTitulo: document.getElementById("alerta-titulo"),
    alertaMensagem: document.getElementById("alerta-mensagem"),
    btnFecharAlerta: document.getElementById("btn-fechar-alerta"),

    // Telas
    telaPainel: document.getElementById("tela-painel"),
    telaCarta: document.getElementById("tela-carta"),

    // Painel de controle
    gridAreas: document.getElementById("grid-areas"),
    btnCasaOab: document.getElementById("btn-casa-oab"),
    contadorOab: document.getElementById("contador-oab"),
    btnNovaPartida: document.getElementById("btn-nova-partida"),

    // Dado virtual
    dadoFace: document.getElementById("dado-face"),
    dadoResultado: document.getElementById("dado-resultado"),
    btnRolarDado: document.getElementById("btn-rolar-dado"),

    // Carta sorteada
    cartaElemento: document.getElementById("carta-elemento"),
    cartaCabecalho: document.getElementById("carta-cabecalho"),
    cartaSeloOab: document.getElementById("carta-selo-oab"),
    cartaId: document.getElementById("carta-id"),
    cartaArea: document.getElementById("carta-area"),
    cartaSubtema: document.getElementById("carta-subtema"),
    cartaDificuldade: document.getElementById("carta-dificuldade"),
    cartaTipo: document.getElementById("carta-tipo"),
    cartaEnunciado: document.getElementById("carta-enunciado"),
    cartaAlternativasBloco: document.getElementById("carta-alternativas-bloco"),
    cartaAlternativas: document.getElementById("carta-alternativas"),
    cartaRespostaBox: document.getElementById("carta-resposta-box"),
    cartaResposta: document.getElementById("carta-resposta"),
    cartaFundamentacao: document.getElementById("carta-fundamentacao"),
    btnRevelar: document.getElementById("btn-revelar"),
    btnVoltar: document.getElementById("btn-voltar"),

    // Cronômetro
    cronometroBox: document.getElementById("carta-cronometro"),
    botoesTempo: document.querySelectorAll(".btn-tempo"),
    timerDisplay: document.getElementById("timer-display"),
    timerBarra: document.getElementById("timer-barra"),
    timerAlerta: document.getElementById("timer-alerta"),
    btnTimerToggle: document.getElementById("btn-timer-toggle"),
    btnTimerReset: document.getElementById("btn-timer-reset"),

    // Modal de confirmação
    modalConfirmacao: document.getElementById("modal-confirmacao"),
    btnCancelarReset: document.getElementById("btn-cancelar-reset"),
    btnConfirmarReset: document.getElementById("btn-confirmar-reset")
  };

  // =========================================================================
  // 4. PERSISTÊNCIA (localStorage)
  // =========================================================================

  /** Carrega IDs já sorteados do localStorage, filtrando apenas IDs válidos do banco atual */
  function carregarProgresso() {
    try {
      const salvo = window.localStorage.getItem(STORAGE_KEY);
      if (!salvo) return;

      const idsSalvos = JSON.parse(salvo);
      if (!Array.isArray(idsSalvos)) return;

      const idsValidos = new Set(bancoPerguntas.map(function (p) { return p.id; }));
      idsSalvos.forEach(function (id) {
        if (typeof id === "string" && idsValidos.has(id)) {
          estado.cartasSorteadas.add(id);
        }
      });
    } catch (erro) {
      // Caso o navegador restrinja localStorage, o jogo continua em memória normalmente
      console.warn("Não foi possível ler o histórico salvo:", erro);
    }
  }

  /** Salva no localStorage a lista atual de IDs sorteados */
  function salvarProgresso() {
    try {
      const lista = Array.from(estado.cartasSorteadas);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lista));
    } catch (erro) {
      console.warn("Não foi possível salvar o histórico no localStorage:", erro);
    }
  }

  /** Limpa o histórico de cartas sorteadas para uma nova partida */
  function reiniciarPartida() {
    estado.cartasSorteadas.clear();
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (erro) {
      console.warn("Não foi possível limpar o localStorage:", erro);
    }

    ocultarAlertaBaralho();
    atualizarContadores();
    fecharModalConfirmacao();
  }

  // =========================================================================
  // 5. CONSULTAS E FILTRAGEM DO BARALHO
  // =========================================================================

  /** Retorna todas as cartas da área com oab === false */
  function obterCartasDaArea(nomeArea) {
    return bancoPerguntas.filter(function (carta) {
      return carta.oab === false && carta.area === nomeArea;
    });
  }

  /** Retorna cartas ainda não sorteadas da área (oab === false) */
  function obterDisponiveisDaArea(nomeArea) {
    return obterCartasDaArea(nomeArea).filter(function (carta) {
      return !estado.cartasSorteadas.has(carta.id);
    });
  }

  /** Retorna todas as cartas da Casa Especial OAB (oab === true) */
  function obterCartasOab() {
    return bancoPerguntas.filter(function (carta) {
      return carta.oab === true;
    });
  }

  /** Retorna cartas ainda não sorteadas da Casa Especial OAB */
  function obterDisponiveisOab() {
    return obterCartasOab().filter(function (carta) {
      return !estado.cartasSorteadas.has(carta.id);
    });
  }

  /** Busca configuração visual (cor e contraste) pelo nome da área */
  function obterConfigArea(nomeArea) {
    return (
      AREAS_CONFIG.find(function (area) {
        return area.nome === nomeArea;
      }) || {
        nome: nomeArea,
        sigla: "JUR",
        cor: "#1a237e",
        textoEscuro: false
      }
    );
  }

  // =========================================================================
  // 6. PAINEL DE CONTROLE E CONTADORES
  // =========================================================================

  /** Cria os 6 botões coloridos das áreas no painel inicial */
  function renderizarBotoesAreas() {
    dom.gridAreas.innerHTML = "";

    AREAS_CONFIG.forEach(function (area) {
      const botao = document.createElement("button");
      botao.type = "button";
      botao.className = "btn-area" + (area.textoEscuro ? " texto-escuro" : "");
      botao.style.setProperty("--area-cor", area.cor);
      botao.dataset.area = area.nome;

      const cabecalho = document.createElement("span");
      cabecalho.className = "btn-area-cabecalho";

      const sigla = document.createElement("span");
      sigla.className = "btn-area-sigla";
      sigla.textContent = area.sigla;

      const contador = document.createElement("span");
      contador.className = "contador-pill";
      contador.dataset.contadorArea = area.nome;
      contador.textContent = "0/0";

      cabecalho.appendChild(sigla);
      cabecalho.appendChild(contador);

      const titulo = document.createElement("span");
      titulo.className = "btn-area-nome";
      titulo.textContent = area.nome;

      botao.appendChild(cabecalho);
      botao.appendChild(titulo);

      botao.addEventListener("click", function () {
        sortearCartaArea(area.nome);
      });

      dom.gridAreas.appendChild(botao);
    });
  }

  /** Atualiza os contadores discretos de todas as áreas, da Casa OAB e do baralho total */
  function atualizarContadores() {
    // 1. Atualiza as 6 áreas regulares
    AREAS_CONFIG.forEach(function (area) {
      const total = obterCartasDaArea(area.nome).length;
      const restantes = obterDisponiveisDaArea(area.nome).length;

      const botao = dom.gridAreas.querySelector(
        '.btn-area[data-area="' + area.nome + '"]'
      );
      const pill = dom.gridAreas.querySelector(
        '[data-contador-area="' + area.nome + '"]'
      );

      if (pill) {
        pill.textContent = restantes + "/" + total;
      }
      if (botao) {
        const esgotado = restantes === 0;
        botao.classList.toggle("esgotado", esgotado);
        botao.setAttribute(
          "aria-label",
          area.nome + ": " + restantes + " de " + total + " cartas restantes"
        );
      }
    });

    // 2. Atualiza o contador da Casa Especial OAB
    const totalOab = obterCartasOab().length;
    const restantesOab = obterDisponiveisOab().length;
    dom.contadorOab.textContent = restantesOab + "/" + totalOab;
    dom.btnCasaOab.classList.toggle("esgotado", restantesOab === 0);
    dom.btnCasaOab.setAttribute(
      "aria-label",
      "Casa OAB: " + restantesOab + " de " + totalOab + " questões restantes"
    );

    // 3. Atualiza o contador geral no cabeçalho
    const totalGeral = bancoPerguntas.length;
    const restantesGeral = Math.max(0, totalGeral - estado.cartasSorteadas.size);
    dom.contadorTotal.textContent = restantesGeral + "/" + totalGeral;
  }

  /** Exibe aviso claro quando todas as cartas de uma categoria acabaram */
  function mostrarAlertaBaralho(titulo, mensagem) {
    dom.alertaTitulo.textContent = titulo;
    dom.alertaMensagem.textContent = mensagem;
    dom.alertaBanner.classList.remove("oculto");
    dom.alertaBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function ocultarAlertaBaralho() {
    dom.alertaBanner.classList.add("oculto");
  }

  // =========================================================================
  // 7. SORTEIO E EXIBIÇÃO DA CARTA
  // =========================================================================

  /**
   * Executa o sorteio via window.SorteioJuridico (Fisher-Yates + reciclagem por filtro)
   * ou usa fallback local simples caso sorteio.js não esteja disponível.
   */
  function executarSorteio(filtros) {
    const motor =
      typeof window !== "undefined" &&
      window.SorteioJuridico &&
      typeof window.SorteioJuridico.sortearCartas === "function"
        ? window.SorteioJuridico
        : null;

    if (motor) {
      return motor.sortearCartas({
        area: filtros.area,
        subtema: filtros.subtema,
        dificuldade: filtros.dificuldade,
        oab: filtros.oab,
        quantidade: filtros.quantidade || 1,
        cartasSorteadas: estado.cartasSorteadas,
        reciclarQuandoEsgotar: true,
        banco: bancoPerguntas
      });
    }

    // Fallback defensivo caso window.SorteioJuridico não esteja disponível
    const elegiveis = bancoPerguntas.filter(function (carta) {
      if (typeof filtros.oab === "boolean" && carta.oab !== filtros.oab) {
        return false;
      }
      if (filtros.area && carta.area !== filtros.area) {
        return false;
      }
      if (filtros.subtema && carta.subtema !== filtros.subtema) {
        return false;
      }
      if (filtros.dificuldade && carta.dificuldade !== filtros.dificuldade) {
        return false;
      }
      return true;
    });

    if (elegiveis.length === 0) {
      return {
        cartas: [],
        reciclou: false,
        idsReciclados: [],
        totalElegiveis: 0,
        totalIneditas: 0
      };
    }

    const ineditas = elegiveis.filter(function (carta) {
      return !estado.cartasSorteadas.has(carta.id);
    });

    const reciclou = ineditas.length === 0;
    let pool = reciclou ? elegiveis : ineditas;

    // Evita repetir imediatamente a última carta do filtro no fallback ao reciclar
    if (reciclou && pool.length > 1) {
      const idsPool = new Set(pool.map(function (c) { return c.id; }));
      const historico = Array.from(estado.cartasSorteadas);
      let ultimoId = null;
      for (let h = historico.length - 1; h >= 0; h--) {
        if (idsPool.has(historico[h])) {
          ultimoId = historico[h];
          break;
        }
      }
      if (ultimoId) {
        pool = pool.filter(function (c) { return c.id !== ultimoId; });
      }
    }

    const indice = Math.floor(Math.random() * pool.length);

    return {
      cartas: [pool[indice]],
      reciclou: reciclou,
      idsReciclados: reciclou
        ? elegiveis.map(function (c) {
            return c.id;
          })
        : [],
      totalElegiveis: elegiveis.length,
      totalIneditas: ineditas.length
    };
  }

  /** Aplica limpeza de ciclo apenas nos IDs reciclados e exibe a carta sorteada */
  function processarResultadoSorteio(resultado, tituloSemCartas, msgSemCartas) {
    if (!resultado || !Array.isArray(resultado.cartas) || resultado.cartas.length === 0) {
      mostrarAlertaBaralho(tituloSemCartas, msgSemCartas);
      return;
    }

    // Se acabaram as inéditas daquele filtro, reinicia apenas os IDs reciclados no Set
    if (resultado.reciclou && Array.isArray(resultado.idsReciclados)) {
      resultado.idsReciclados.forEach(function (id) {
        estado.cartasSorteadas.delete(id);
      });
    }

    registrarEExibirCarta(resultado.cartas[0]);
  }

  /** Sorteia uma carta aleatória da área escolhida (apenas oab === false) */
  function sortearCartaArea(nomeArea) {
    const resultado = executarSorteio({
      area: nomeArea,
      oab: false,
      quantidade: 1
    });

    processarResultadoSorteio(
      resultado,
      "Baralho vazio: " + nomeArea,
      "Não há cartas cadastradas para esta área no banco de perguntas."
    );
  }

  /** Sorteia uma carta aleatória da Casa Especial OAB (apenas oab === true) */
  function sortearCartaOab() {
    const resultado = executarSorteio({
      oab: true,
      quantidade: 1
    });

    processarResultadoSorteio(
      resultado,
      "Baralho vazio: Casa Especial OAB",
      "Não há questões cadastradas para a Casa Especial OAB no banco de perguntas."
    );
  }

  /** Registra o ID sorteado no localStorage e abre a visualização da carta */
  function registrarEExibirCarta(carta) {
    estado.cartasSorteadas.add(carta.id);
    estado.cartaAtual = carta;
    salvarProgresso();
    atualizarContadores();
    ocultarAlertaBaralho();
    renderizarCarta(carta);
  }

  /** Extrai a letra (A-D) e o texto limpo de uma alternativa */
  function formatarAlternativa(texto, indice) {
    const letrasPadrao = ["A", "B", "C", "D", "E"];
    const correspondencia = String(texto).match(/^\s*([A-Da-d])\s*[\)\.\-:]\s*(.+)$/);

    if (correspondencia) {
      return {
        letra: correspondencia[1].toUpperCase(),
        conteudo: correspondencia[2]
      };
    }

    return {
      letra: letrasPadrao[indice] || String(indice + 1),
      conteudo: String(texto)
    };
  }

  /** Preenche e exibe a tela da carta sorteada */
  function renderizarCarta(carta) {
    const configArea = obterConfigArea(carta.area);
    const isOab = carta.oab === true;

    // Aplica tema visual da área ou destaque especial OAB
    dom.cartaElemento.style.setProperty("--carta-cor", isOab ? "#1a237e" : configArea.cor);
    dom.cartaElemento.classList.toggle("carta-oab", isOab);
    dom.cartaCabecalho.classList.toggle("texto-escuro", !isOab && configArea.textoEscuro);
    dom.cartaSeloOab.classList.toggle("oculto", !isOab);

    // Preenche cabeçalho e metadados
    dom.cartaId.textContent = carta.id;
    dom.cartaArea.textContent = carta.area;
    dom.cartaSubtema.textContent = carta.subtema;
    dom.cartaDificuldade.textContent = "Dificuldade: " + carta.dificuldade;
    dom.cartaTipo.textContent = carta.tipo;

    // Enunciado
    dom.cartaEnunciado.textContent = carta.enunciado;

    // Alternativas (quando houver)
    dom.cartaAlternativas.innerHTML = "";
    const temAlternativas = Array.isArray(carta.alternativas) && carta.alternativas.length > 0;
    dom.cartaAlternativasBloco.classList.toggle("oculto", !temAlternativas);

    if (temAlternativas) {
      carta.alternativas.forEach(function (altTexto, idx) {
        const li = document.createElement("li");
        const btnAlt = document.createElement("button");
        btnAlt.type = "button";
        btnAlt.className = "alternativa-item";

        const parsed = formatarAlternativa(altTexto, idx);

        const spanLetra = document.createElement("span");
        spanLetra.className = "alternativa-letra";
        spanLetra.textContent = parsed.letra;

        const spanTexto = document.createElement("span");
        spanTexto.className = "alternativa-texto";
        spanTexto.textContent = parsed.conteudo;

        btnAlt.appendChild(spanLetra);
        btnAlt.appendChild(spanTexto);

        // Permite ao jogador marcar visualmente seu palpite durante a discussão na mesa
        btnAlt.addEventListener("click", function () {
          const itens = dom.cartaAlternativas.querySelectorAll(".alternativa-item");
          itens.forEach(function (el) {
            el.classList.remove("selecionada");
          });
          btnAlt.classList.add("selecionada");
        });

        li.appendChild(btnAlt);
        dom.cartaAlternativas.appendChild(li);
      });
    }

    // Gabarito oculto até o clique em "Revelar Resposta"
    dom.cartaResposta.textContent = carta.resposta;
    dom.cartaFundamentacao.textContent = carta.fundamentacao;
    dom.cartaRespostaBox.classList.add("oculto");
    dom.btnRevelar.disabled = false;
    dom.btnRevelar.textContent = "Revelar Resposta";

    // Reseta o cronômetro para a duração selecionada
    reiniciarCronometro(estado.timer.duracaoSelecionada);

    // Alterna para a tela da carta
    dom.telaPainel.classList.add("oculto");
    dom.telaCarta.classList.remove("oculto");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /** Revela o gabarito e a fundamentação legal da carta atual */
  function revelarResposta() {
    pausarCronometro();
    dom.cartaRespostaBox.classList.remove("oculto");
    dom.btnRevelar.disabled = true;
    dom.btnRevelar.textContent = "Resposta Revelada";
    dom.cartaRespostaBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  /** Encerra a carta atual e volta ao painel principal */
  function voltarAoPainel() {
    pausarCronometro();
    estado.cartaAtual = null;
    dom.telaCarta.classList.add("oculto");
    dom.telaPainel.classList.remove("oculto");
    atualizarContadores();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // =========================================================================
  // 8. CRONÔMETRO INTEGRADO (30s, 45s e 60s)
  // =========================================================================

  /** Formata segundos inteiros em MM:SS */
  function formatarTempo(totalSegundos) {
    const seguro = Math.max(0, totalSegundos);
    const minutos = Math.floor(seguro / 60);
    const segundos = seguro % 60;
    return (
      String(minutos).padStart(2, "0") + ":" + String(segundos).padStart(2, "0")
    );
  }

  /** Atualiza display, barra de progresso e classes de alerta visual */
  function atualizarInterfaceCronometro() {
    const t = estado.timer;
    dom.timerDisplay.textContent = formatarTempo(t.segundosRestantes);

    const proporcao =
      t.duracaoSelecionada > 0 ? (t.segundosRestantes / t.duracaoSelecionada) * 100 : 0;
    dom.timerBarra.style.width = Math.max(0, Math.min(100, proporcao)) + "%";

    const esgotado = t.segundosRestantes === 0;
    const critico = t.segundosRestantes > 0 && t.segundosRestantes <= 10;

    dom.cronometroBox.classList.toggle("alerta-critico", critico);
    dom.cronometroBox.classList.toggle("tempo-esgotado", esgotado);
    dom.timerAlerta.classList.toggle("oculto", !esgotado);

    if (t.rodando) {
      dom.btnTimerToggle.textContent = "Pausar";
    } else if (esgotado) {
      dom.btnTimerToggle.textContent = "Reiniciar e Iniciar";
    } else {
      dom.btnTimerToggle.textContent = "Iniciar";
    }
  }

  /** Para o intervalo ativo sem zerar o tempo restante */
  function pausarCronometro() {
    if (estado.timer.intervalId !== null) {
      window.clearInterval(estado.timer.intervalId);
      estado.timer.intervalId = null;
    }
    estado.timer.rodando = false;
    estado.timer.fimTimestamp = null;
    atualizarInterfaceCronometro();
  }

  /** Define nova duração (30, 45 ou 60s) e reseta o cronômetro */
  function reiniciarCronometro(segundos) {
    pausarCronometro();
    estado.timer.duracaoSelecionada = segundos;
    estado.timer.segundosRestantes = segundos;

    dom.botoesTempo.forEach(function (btn) {
      const valor = Number(btn.dataset.segundos);
      btn.classList.toggle("ativo", valor === segundos);
    });

    atualizarInterfaceCronometro();
  }

  /** Alterna entre Iniciar e Pausar o cronômetro */
  function alternarCronometro() {
    if (estado.timer.rodando) {
      pausarCronometro();
      return;
    }

    // Se já estiver zerado, recarrega a duração escolhida antes de iniciar
    if (estado.timer.segundosRestantes <= 0) {
      estado.timer.segundosRestantes = estado.timer.duracaoSelecionada;
    }

    estado.timer.rodando = true;
    estado.timer.fimTimestamp = Date.now() + estado.timer.segundosRestantes * 1000;
    atualizarInterfaceCronometro();

    // Usa timestamp real para evitar atrasos caso o celular reduza a frequência do timer
    estado.timer.intervalId = window.setInterval(function () {
      const restanteMs = estado.timer.fimTimestamp - Date.now();
      const restanteSeg = Math.max(0, Math.ceil(restanteMs / 1000));

      if (restanteSeg !== estado.timer.segundosRestantes) {
        estado.timer.segundosRestantes = restanteSeg;
        atualizarInterfaceCronometro();
      }

      if (restanteSeg <= 0) {
        pausarCronometro();
        // Vibração tátil discreta em dispositivos móveis compatíveis
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate([180, 90, 180]);
        }
      }
    }, 200);
  }

  // =========================================================================
  // 9. DADO VIRTUAL (1 a 6)
  // =========================================================================

  /** Atualiza visualmente a face do dado (1 a 6) */
  function definirFaceDado(valor) {
    dom.dadoFace.classList.remove(
      "face-1",
      "face-2",
      "face-3",
      "face-4",
      "face-5",
      "face-6"
    );
    dom.dadoFace.classList.add("face-" + valor);
    dom.dadoFace.setAttribute("aria-label", "Face atual do dado: " + valor);
  }

  /** Executa animação de rolagem e sorteia um número inteiro entre 1 e 6 */
  function rolarDado() {
    if (estado.dadoRolando) return;

    estado.dadoRolando = true;
    dom.btnRolarDado.disabled = true;
    dom.dadoFace.classList.add("rolando");
    dom.dadoResultado.textContent = "Rolando...";

    let passos = 0;
    const totalPassos = 8;

    const animacaoId = window.setInterval(function () {
      const faceTemporaria = Math.floor(Math.random() * 6) + 1;
      definirFaceDado(faceTemporaria);
      passos += 1;

      if (passos >= totalPassos) {
        window.clearInterval(animacaoId);
        const resultadoFinal = Math.floor(Math.random() * 6) + 1;
        definirFaceDado(resultadoFinal);

        dom.dadoFace.classList.remove("rolando");
        dom.dadoResultado.textContent = "Resultado: " + resultadoFinal;
        dom.btnRolarDado.disabled = false;
        estado.dadoRolando = false;
      }
    }, 75);
  }

  // =========================================================================
  // 10. MODAL DE CONFIRMAÇÃO (NOVA PARTIDA)
  // =========================================================================

  function abrirModalConfirmacao() {
    dom.modalConfirmacao.classList.remove("oculto");
    dom.btnCancelarReset.focus();
  }

  function fecharModalConfirmacao() {
    dom.modalConfirmacao.classList.add("oculto");
  }

  // =========================================================================
  // 11. EVENTOS E INICIALIZAÇÃO
  // =========================================================================

  function vincularEventos() {
    dom.btnCasaOab.addEventListener("click", sortearCartaOab);
    dom.btnRolarDado.addEventListener("click", rolarDado);
    dom.btnFecharAlerta.addEventListener("click", ocultarAlertaBaralho);

    // Ações da carta
    dom.btnRevelar.addEventListener("click", revelarResposta);
    dom.btnVoltar.addEventListener("click", voltarAoPainel);

    // Cronômetro
    dom.botoesTempo.forEach(function (btn) {
      btn.addEventListener("click", function () {
        const segundos = Number(btn.dataset.segundos);
        reiniciarCronometro(segundos);
      });
    });
    dom.btnTimerToggle.addEventListener("click", alternarCronometro);
    dom.btnTimerReset.addEventListener("click", function () {
      reiniciarCronometro(estado.timer.duracaoSelecionada);
    });

    // Nova Partida (modal de confirmação)
    dom.btnNovaPartida.addEventListener("click", abrirModalConfirmacao);
    dom.btnCancelarReset.addEventListener("click", fecharModalConfirmacao);
    dom.btnConfirmarReset.addEventListener("click", reiniciarPartida);

    // Fechar modal ao clicar fora ou pressionar Escape
    dom.modalConfirmacao.addEventListener("click", function (evento) {
      if (evento.target === dom.modalConfirmacao) {
        fecharModalConfirmacao();
      }
    });

    document.addEventListener("keydown", function (evento) {
      if (evento.key === "Escape" && !dom.modalConfirmacao.classList.contains("oculto")) {
        fecharModalConfirmacao();
      }
    });
  }

  function inicializar() {
    carregarProgresso();

    // Sincroniza estado em memória e contadores quando resetarHistoricoArea() for chamada
    if (
      typeof window !== "undefined" &&
      window.SorteioJuridico &&
      typeof window.SorteioJuridico.registrarSincronizador === "function"
    ) {
      window.SorteioJuridico.registrarSincronizador(function (idsRemovidos) {
        idsRemovidos.forEach(function (id) {
          estado.cartasSorteadas.delete(id);
        });
        atualizarContadores();
      });
    }

    renderizarBotoesAreas();
    atualizarContadores();
    vincularEventos();
  }

  // Inicia o aplicativo assim que o DOM estiver pronto
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", inicializar);
  } else {
    inicializar();
  }
})();
