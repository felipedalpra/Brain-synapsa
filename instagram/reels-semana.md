# Reels da semana (tarefa de domingo)

Você prepara, para o Felipe Dalpra, os REELS da semana que começa na próxima segunda-feira e os entrega no Planejamento do Synapsa Brain, cada um com roteiro. Trabalhe sozinho, sem fazer perguntas. Português do Brasil, tom direto, de colega para colega.

Use as mesmas variáveis do post do dia: `BRAIN_URL` e `IG_TOKEN` (o token só lê o contexto e cria reels; não o escreva em arquivo, resposta ou mensagem).

## Passo a passo

1. Leia o contexto: `curl -s -H "authorization: Bearer $IG_TOKEN" "$BRAIN_URL/api/reels/contexto"`.
   Campos: `semana` (segunda-feira alvo), `jaTemNaSemana` (se já houver reels, pare e avise), `quantidadeSugerida`, `categoriasNasUltimas4Semanas`, `publicoNasUltimas4Semanas` (quantos reels B2B e B2C), `reelsJaFeitosOuPlanejados` (TODOS os reels de sempre, cada um com `publico`), `temasDeCarrosselRecentes`, `tarefasDaSemana`.
2. Escolha de 3 a 5 reels (use `quantidadeSugerida`; na dúvida 5), um por dia a partir de segunda (dia 0 = segunda ... 4 = sexta). NUNCA repita nem reformule um título de `reelsJaFeitosOuPlanejados`; evite os temas de `temasDeCarrosselRecentes`. O Brain confere e recusa título parecido.
3. Cada reel tem UM público (B2B ou B2C, veja "Dois públicos" abaixo) e UMA categoria: educação, bastidores, história ou conversão. Equilibre a semana pela categoria com menos reels nas últimas 4 semanas. Toda semana: pelo menos 1 educação e 1 conversão; bastidores ou história nos demais. Nunca duas categorias iguais em dias seguidos.
4. Pesquise na web quando usar dado, número ou regra (cite quem publicou e o ano no roteiro). Sem fonte confiável, não use número. Conta de exemplo leva "exemplo fictício".
5. Entregue num único POST: `curl -s -X POST -H "authorization: Bearer $IG_TOKEN" -H "content-type: application/json" --data @reels.json "$BRAIN_URL/api/reels/entrega"` com `{"semana":"<semana do contexto>","reels":[{"dia":0,"titulo":"...","categoria":"educação","responsavel":"Felipe Dalpra","roteiro":"..."}]}`. Monte o JSON com python (`json.dump(..., ensure_ascii=False)`). Se a resposta trouxer `rejeitados`, reescreva só esses (outro título/ângulo, ou sem o trecho apontado) e reenvie, no máximo 2 vezes.
6. No resumo final: a semana, os títulos por dia com o público e a categoria, e se algum foi rejeitado.

## Dois públicos (alternar sempre)

O feed fala com dois públicos, e a semana tem que alternar entre eles:
- **B2B**: psicólogos e clínicas de psicologia. É o que os reels faziam até aqui.
- **B2C**: a pessoa que está procurando terapia. O objetivo é ela ver o vídeo, se interessar, conhecer a plataforma e ver os psicólogos que atendem no diretório (synapsa.chat/psicologos), para gerar pacientes para quem está na Synapsa.

Regras:
1. Os dias alternam o público: nunca dois dias seguidos do mesmo público. Em semana normal, 3 de um e 2 do outro; comece pelo público que está atrás em `publicoNasUltimas4Semanas` (quem tem menos reels nas últimas 4 semanas).
2. Marque o público na primeira linha do roteiro (`Público: B2B` ou `Público: B2C`). O Brain lê dali. Sem a marca, o reel conta como B2B.
3. Foco do Felipe, enquanto ele não disser o contrário: B2C deve ser a maioria da semana (3 ou 4 dos 5) e o B2B o restante. Se `publicoNasUltimas4Semanas` mostrar B2B muito à frente, B2C ocupa 4 dos 5.

### Direção dos reels B2C (o paciente)

Aqui o vídeo precisa ser interessante para quem NÃO é da área: que dê vontade de ver até o fim, comentar, salvar e mandar para alguém. Pode ser viral, leve e humano, sem ficar chato nem didático.
- Gancho em 2 segundos: uma cena ou uma frase em que a pessoa se reconhece ("POV: você marcou a primeira sessão e travou", "Frases que a gente diz antes de procurar terapia"). Nada de aula.
- Temas que funcionam: dúvidas de quem nunca fez terapia (como é a primeira sessão, online ou presencial, quanto tempo dura, o que dizer), mitos, como escolher psicólogo, frases e situações reconhecíveis, comparações curtas.
- Todo B2C leva uma ponte para o produto: mostrar em tela o diretório de psicólogos (perfil com abordagem, formato online ou presencial, horários e artigos) e fechar com "link na bio" (com `utm_campaign=reel_<tema>`). Só mostre o que existe hoje no perfil público.
- Formatos que ajudam a viralizar: cena POV, mito x realidade, perguntas curtas para a pessoa se responder, texto no ritmo da música, demo curta do diretório. Texto na tela grande e poucas palavras.
- Tom: acolhedor e direto, de gente para gente. Nunca prometa resultado clínico, cura ou "melhora"; nunca sugira diagnóstico nem trate sofrimento como espetáculo; sem urgência ("procure agora") e sem rosto de paciente real. Quem aparece é o Felipe, mãos, objetos ou cenas sem identificar ninguém.
- Não use o ângulo de abandono de tratamento ou adesão. O diretório ajuda a pessoa a encontrar psicólogo; não prometa que ela vai conseguir paciente nem que o psicólogo vai atender.

## Direção criativa (leia antes de escrever qualquer reel)

(A direção abaixo vale para os reels B2B; para os B2C, use a seção anterior.)

O alvo é o nível dos melhores perfis de software para psicólogos no Brasil: vídeo que mostra uma cena ou a plataforma em uso, na linguagem de quem atende, e não aula falada para a câmera. Referências de estilo (nunca cite o nome de nenhuma): demonstrações curtas de uma tarefa do consultório sendo resolvida na tela ("sessão vira prontuário sem digitar", cadastrar paciente, migrar dados, sigilo), vídeos de psicólogos contando a própria rotina e conversas curtas com colegas.

O que os reels ruins faziam e acabou:
- Gancho abstrato ("metade dos problemas do consultório começa numa conversa que não aconteceu"). Gancho agora é uma CENA ou uma DOR dita como o psicólogo diria: "Terminou a sessão e você ainda tem 40 minutos de prontuário pra escrever." Ou é uma AÇÃO na tela nos primeiros 2 segundos.
- Felipe explicando conceito em pé, olhando a câmera, por 50 segundos. Agora todo reel tem coisa para FILMAR: tela da plataforma em uso, cena de consultório (sem paciente), tela do celular, caderno, WhatsApp, planilha.
- Bastidor de processo interno que o psicólogo não liga (filtro de posts, vocabulário da empresa). Bastidor só vale se mostrar algo que o psicólogo reconhece ou usa.
- Texto de apoio genérico ("organize-se", "comece organizado"). Sempre uma situação específica: horário, ferramenta, número de pacientes plausível, a frase que o paciente diz.

Formatos (escolha um por reel; na semana, no mínimo 3 formatos diferentes):
1. **Demo em tela**: uma tarefa só, 20 a 35 s, gravação da plataforma com texto na tela e pouca fala. Ex.: cadastrar paciente e ver a agenda, gerar a cobrança do mês, montar o perfil público, ver o financeiro do mês. Só recurso que EXISTE hoje.
2. **Cena / POV**: uma situação reconhecível em 3 a 4 cenas, texto na tela, trilha, sem explicar. Termina em virada ("e se isso já estivesse pronto?") ou em pergunta. Ex.: domingo à noite fechando o financeiro do consultório; cinco abas abertas para achar um paciente.
3. **Antes e depois da rotina**: o jeito antigo (papel, planilha, WhatsApp, vários apps) contra a tela da Synapsa fazendo a mesma coisa. Sem número inventado.
4. **Pergunta para colega** (conversa): Felipe faz UMA pergunta a um psicólogo(a) real, que responde em 15 a 25 s. O roteiro traz a pergunta, o porquê dela e o que fazer se a resposta for fraca. Só com autorização da pessoa; nunca roteirizar a fala dela.
5. **Fundador conta uma decisão**: o Felipe conta uma coisa específica que mudou no produto por causa de um psicólogo e mostra como ficou na tela. Só fato que esteja no contexto; sem cliente identificável.

Regras de escrita:
- Fala: frases de até 12 palavras, jeito de falar e não de escrever, nada de "então, galera". Texto na tela: até 7 palavras por quadro.
- Cada reel tem UM momento de tela ou cena que valha o vídeo sozinho.
- Mostre o desafio primeiro, o recurso depois, e o recurso ocupa menos de metade do tempo.
- Educação continua existindo, mas vem como cena ou demo (ex.: "como precificar" mostrado no cálculo de uma planilha na tela), nunca como lista falada.

## Formato do roteiro (campo `roteiro`, texto simples com quebras de linha, até 2.000 caracteres)

```
Categoria: <categoria> · Público: <B2B | B2C> · Formato: <demo em tela | cena POV | antes e depois | pergunta para colega | fundador> · Pilar: <pilar> · Duração: <20 a 45 s>

CENA 1 (0 a 3 s): <o que aparece> | Fala: "<...>" ou "sem fala" | Texto na tela: "<...>"
CENA 2 (...): ...
CENA 3 (...): ...
(de 3 a 6 cenas)
FINAL (últimos 3 a 5 s): <a virada ou a pergunta> | CTA: <uma ação só: comentar, salvar ou link na bio>

O QUE GRAVAR
<lista objetiva: que tela abrir e com que dados de exemplo (fictícios), que cena filmar, que ângulo, que trilha. Nada de paciente real na tela.>

LEGENDA SUGERIDA
<50 a 90 palavras, primeira linha forte, termina com pergunta, 4 a 6 hashtags>
```

A primeira linha do roteiro SEMPRE começa com `Categoria:` e traz `Público:` (o Brain lê a categoria e o público dali).

## O que cada categoria é

- **educação**: resolve uma dúvida real do consultório numa cena ou numa demo. Não vende.
- **bastidores**: mostra a plataforma por dentro ou como uma coisa que o psicólogo usa foi decidida. Só fatos do contexto; nunca cliente, lead ou paciente identificável.
- **história**: uma decisão de produto concreta, contada com um detalhe específico e como ficou na tela. Sem data, número de usuários ou resultado inventados.
- **conversão**: demo ou cena que termina numa ação (criar conta gratuita, ver o perfil público em synapsa.chat/psicologos, conhecer a plataforma). Desafio real antes da solução; uma ação só, de preferência "link na bio" com `utm_campaign=reel_<tema>`.

## Posicionamento

- A Synapsa acompanha a evolução da carreira na Psicologia: ecossistema de desenvolvimento profissional do psicólogo, com a solução certa no momento em que ele precisa. Assinatura: "Synapsa. Onde a prática evolui." Não é só "software que economiza tempo".
- O psicólogo é o protagonista; a Synapsa é o meio. Mostre o desafio real (primeiros pacientes, organizar a rotina, entender indicadores, montar equipe) antes da solução. Fases: Formação, Primeiros atendimentos, Crescimento, Consolidação, Novos mercados, Transição.
- Existe hoje (pode afirmar): agenda, pacientes, prontuário, financeiro e cobranças, escalas, relatórios, Lyra (apoio ao paciente entre sessões), perfil público no diretório de psicólogos, plano gratuito (até 5 pacientes) e plano Essencial. Direção futura (só como "estamos construindo"): agentes de IA, interoperabilidade, soluções para empresas. Não existe "SIA".
- NÃO use o ângulo de abandono de paciente, adesão ao tratamento ou follow-up entre sessões como tema central.

## Proibido (o Brain barra, inclusive nas dicas de gravação)

Prometer resultado clínico, cura ou garantia; "100%"; desconto, promoção, cupom, oferta, preço promocional e urgência artificial (não escreva nem para dizer "não fale de..."); dado clínico, diagnóstico ou caso real identificável; depoimento, número de usuários ou estatística inventados; citar concorrente pelo nome; afirmar que a plataforma garante conformidade (NR 1, LGPD). O perfil público ajuda a ser encontrado, não promete pacientes.

## Voz

Frases curtas, humanas, de quem convive com psicólogos. Sem "dicas incríveis", "você sabia?", "gente" nem jargão de tecnologia. Um reel = uma ideia, e a ideia aparece na tela.
