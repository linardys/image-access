# ImageAccess AI

Extensão do Chrome que descreve imagens para quem usa leitor de tela. A pessoa aperta um atalho, e a descrição é anunciada pelo próprio leitor.

## O problema

Muitas imagens na internet não têm texto alternativo, ou têm textos que não ajudam, como "imagem", "IMG_1234.jpg" ou "Pode ser uma imagem de...". Quem usa leitor de tela fica sem saber o que está ali.

## Como funciona

1. A pessoa leva o foco até a imagem e aperta `Alt+Shift+D`.
2. A extensão localiza a imagem e avalia o texto alternativo que ela já tem.
3. A inteligência artificial embutida no Chrome descreve a imagem no próprio computador. Quem preferir pode usar o Gemini, pela internet.
4. O leitor de tela anuncia a descrição, sem tirar a pessoa de onde ela estava.

Com `Alt+Shift+Q`, dá para fazer perguntas sobre a última imagem descrita.

## Recursos

- **Descrição no próprio computador,** sem chave e sem enviar a imagem.
- **Sem IA disponível,** lê o que a página informa sobre a imagem e avisa que não é uma descrição visual.
- **Avisa quando a imagem descrita não é exatamente a do foco.**
- **Três níveis de descrição:** resumido, detalhado e contextual, que também usa a legenda e o texto da publicação.
- **Avaliação do texto alternativo:** diferencia o ausente, o genérico, o nome de arquivo, o automático, o muito curto e o adequado.
- **Descrições em português, espanhol e inglês.**
- **Histórico opcional,** desligado por padrão, que nunca guarda imagens.

## Privacidade

- Nada é capturado sem que a pessoa acione o atalho.
- No modo padrão, a imagem não sai do computador.
- Nos modos opcionais, Gemini ou servidor próprio, a imagem só é enviada depois que a pessoa aceita o termo. Vai só a imagem identificada, nunca a página inteira. No nível contextual, também vão o texto alternativo, a legenda e um trecho da publicação.
- A última imagem fica só na memória do navegador, até ele ser fechado.
- No modo Gemini, cada pessoa usa a própria chave, que fica guardada no computador dela.

No plano gratuito do Gemini, o Google informa que pode usar o conteúdo enviado para melhorar os produtos dele. Evite descrever documentos e outras imagens sigilosas.

## Decisões do projeto

- **A IA não identifica pessoas nem deduz características sensíveis.** As instruções pedem que ela descreva só o que é visível e avise quando não tiver certeza.
- **O texto da página é tratado como não confiável,** para dificultar que um site tente dar ordens à IA.
- **Poucas permissões.** O código só entra na página quando o atalho é usado.

## Como instalar

1. Baixe este repositório: **Code > Download ZIP** e extraia.
2. No Chrome, abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
3. Escolha **Carregar sem compactação** e selecione a pasta extraída.
4. Nas opções da extensão, ative **Baixar inteligência artificial local**. O download é feito uma vez só e ocupa cerca de 4 GB.

Requer o Chrome 116 ou mais recente. A descrição local requer o Chrome 138 ou mais recente, 22 GB livres no disco e uma placa de vídeo com mais de 4 GB de memória, ou 16 GB de memória RAM. Para usar o Gemini, escolha esse modo nas opções, aceite o termo e salve sua chave.

## Tecnologias

JavaScript sem frameworks, Chrome Extensions (Manifest V3), IA embutida do Chrome (Prompt API e Translator API) e API do Gemini.

## Limitações

- Versão 0.7.0, em teste. Ainda não foi testada com o NVDA nem publicada na Chrome Web Store.
- A IA local descreve em inglês e a extensão traduz, o que pode gerar algumas palavras estranhas.
- A primeira descrição local demora mais, porque o modelo precisa ser carregado.
- As descrições são geradas por IA e podem conter erros.
- Ainda não descreve imagens dentro de quadros incorporados (iframes).
- O Chrome não deixa extensões funcionarem em algumas páginas, como as de configuração e a Chrome Web Store.
- As opções trazem um modo avançado, por servidor próprio. O código desse servidor não está neste repositório.

## Autor

Bruno Barbosa ([@linardys](https://github.com/linardys))
