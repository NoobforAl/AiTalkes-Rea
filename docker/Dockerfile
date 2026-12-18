# Linux command-line tools for recon and disassembly of the binaries in targets/ (make shell).
FROM ubuntu:24.04

RUN apt-get update \
	&& DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
		bash-completion binutils binwalk bsdextrautils checksec elfutils ent file gdb hexedit jq less \
		libimage-exiftool-perl ltrace make nasm patchelf procps python3 python3-pefile python3-pyelftools \
		radare2 ripgrep strace upx-ucl vim-tiny xxd yara \
	&& rm -rf /var/lib/apt/lists/*

COPY recon straddr xrefs /usr/local/bin/
COPY cheat.txt /etc/re-cheat.txt
# a Windows checkout may have CRLF line endings, which break the shebang
RUN sed -i 's/\r$//' /usr/local/bin/recon /usr/local/bin/straddr /usr/local/bin/xrefs /etc/re-cheat.txt \
	&& chmod 755 /usr/local/bin/recon /usr/local/bin/straddr /usr/local/bin/xrefs \
	&& useradd --create-home --shell /bin/bash re && chmod 755 /home/re \
	&& mkdir -p /targets /work && chown re:re /work \
	&& printf '%s\n' "alias cheat='cat /etc/re-cheat.txt'" "alias ll='ls -la'" \
		"alias objdump='objdump -M intel'" "PS1='\[\e[1;32m\]re\[\e[0m\]:\w\$ '" 'cheat' >> /home/re/.bashrc

ENV HOME=/home/re
USER re
WORKDIR /targets
CMD ["bash"]
