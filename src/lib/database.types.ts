export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ifood_lancamentos: {
        Row: {
          id: number
          importacao_id: string
          competencia: string
          fato_gerador: string | null
          tipo: string
          descricao: string | null
          categoria: string
          valor: number
          base_calculo: number | null
          percentual: number | null
          pedido_id: string | null
          pedido_curto: string | null
          data_pedido: string | null
          data_repasse: string | null
          valor_cesta: number | null
          responsavel: string | null
          impacto_repasse: boolean | null
          metodo_pagamento: string | null
          apuracao_inicio: string | null
          apuracao_fim: string | null
          id_saldo: string | null
        }
        Insert: {
          id?: number
          importacao_id?: string
          competencia?: string
          fato_gerador?: string | null
          tipo?: string
          descricao?: string | null
          categoria?: string
          valor?: number
          base_calculo?: number | null
          percentual?: number | null
          pedido_id?: string | null
          pedido_curto?: string | null
          data_pedido?: string | null
          data_repasse?: string | null
          valor_cesta?: number | null
          responsavel?: string | null
          impacto_repasse?: boolean | null
          metodo_pagamento?: string | null
          apuracao_inicio?: string | null
          apuracao_fim?: string | null
          id_saldo?: string | null
        }
        Update: {
          id?: number
          importacao_id?: string
          competencia?: string
          fato_gerador?: string | null
          tipo?: string
          descricao?: string | null
          categoria?: string
          valor?: number
          base_calculo?: number | null
          percentual?: number | null
          pedido_id?: string | null
          pedido_curto?: string | null
          data_pedido?: string | null
          data_repasse?: string | null
          valor_cesta?: number | null
          responsavel?: string | null
          impacto_repasse?: boolean | null
          metodo_pagamento?: string | null
          apuracao_inicio?: string | null
          apuracao_fim?: string | null
          id_saldo?: string | null
        }
        Relationships: []
      }
      ifood_relatorio_importacoes: {
        Row: {
          id: string
          competencia: string
          arquivo_nome: string | null
          linhas: number
          importado_por: string | null
          importado_em: string
          cobertura_inicio: string | null
          cobertura_fim: string | null
          resumo: Json | null
        }
        Insert: {
          id?: string
          competencia?: string
          arquivo_nome?: string | null
          linhas?: number
          importado_por?: string | null
          importado_em?: string
          cobertura_inicio?: string | null
          cobertura_fim?: string | null
          resumo?: Json | null
        }
        Update: {
          id?: string
          competencia?: string
          arquivo_nome?: string | null
          linhas?: number
          importado_por?: string | null
          importado_em?: string
          cobertura_inicio?: string | null
          cobertura_fim?: string | null
          resumo?: Json | null
        }
        Relationships: []
      }
      anotaai_eventos: {
        Row: {
          erro: string | null
          id: string
          payload: Json | null
          pedido_ref: string | null
          processado: boolean | null
          recebido_em: string | null
          tipo: string | null
        }
        ComputedFields: never
        Insert: {
          erro?: string | null
          id?: string
          payload?: Json | null
          pedido_ref?: string | null
          processado?: boolean | null
          recebido_em?: string | null
          tipo?: string | null
        }
        Update: {
          erro?: string | null
          id?: string
          payload?: Json | null
          pedido_ref?: string | null
          processado?: boolean | null
          recebido_em?: string | null
          tipo?: string | null
        }
        Relationships: []
      }
      ativos_fixos: {
        Row: {
          categoria: string
          created_at: string | null
          data_aquisicao: string
          descricao: string | null
          fornecedor: string | null
          id: string
          nf_entrada_id: string | null
          nome: string
          observacoes: string | null
          parcelas: number | null
          status: string
          valor_total: number
          vida_util_meses: number | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          created_at?: string | null
          data_aquisicao: string
          descricao?: string | null
          fornecedor?: string | null
          id?: string
          nf_entrada_id?: string | null
          nome: string
          observacoes?: string | null
          parcelas?: number | null
          status?: string
          valor_total: number
          vida_util_meses?: number | null
        }
        Update: {
          categoria?: string
          created_at?: string | null
          data_aquisicao?: string
          descricao?: string | null
          fornecedor?: string | null
          id?: string
          nf_entrada_id?: string | null
          nome?: string
          observacoes?: string | null
          parcelas?: number | null
          status?: string
          valor_total?: number
          vida_util_meses?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ativos_fixos_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "nf_entrada"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativos_fixos_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_entrada_atual"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativos_fixos_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_pendentes"
            referencedColumns: ["id"]
          },
        ]
      }
      auditoria_acesso: {
        Row: {
          acao: string
          alvo: string | null
          alvo_id: string | null
          ator: string | null
          ator_email: string | null
          ator_nome: string | null
          ator_papel: string | null
          criado_em: string
          detalhe: Json | null
          id: number
          ip: string | null
          origem: string
          qtd: number | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          alvo?: string | null
          alvo_id?: string | null
          ator?: string | null
          ator_email?: string | null
          ator_nome?: string | null
          ator_papel?: string | null
          criado_em?: string
          detalhe?: Json | null
          id?: never
          ip?: string | null
          origem?: string
          qtd?: number | null
        }
        Update: {
          acao?: string
          alvo?: string | null
          alvo_id?: string | null
          ator?: string | null
          ator_email?: string | null
          ator_nome?: string | null
          ator_papel?: string | null
          criado_em?: string
          detalhe?: Json | null
          id?: never
          ip?: string | null
          origem?: string
          qtd?: number | null
        }
        Relationships: []
      }
      bi_caixa: {
        Row: {
          categoria: string | null
          competencia: string | null
          conta: string | null
          created_at: string | null
          data: string
          descricao: string | null
          id: string
          origem: string | null
          tipo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          competencia?: string | null
          conta?: string | null
          created_at?: string | null
          data: string
          descricao?: string | null
          id?: string
          origem?: string | null
          tipo: string
          valor: number
        }
        Update: {
          categoria?: string | null
          competencia?: string | null
          conta?: string | null
          created_at?: string | null
          data?: string
          descricao?: string | null
          id?: string
          origem?: string | null
          tipo?: string
          valor?: number
        }
        Relationships: []
      }
      bi_vendas_diarias: {
        Row: {
          competencia: string | null
          created_at: string | null
          custo_insumos: number
          data: string
          descricao: string | null
          despesas: number
          diarias: number
          faturamento: number
          id: string
          origem: string | null
          outros: number
          taxas: number
          tipo: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          competencia?: string | null
          created_at?: string | null
          custo_insumos?: number
          data: string
          descricao?: string | null
          despesas?: number
          diarias?: number
          faturamento?: number
          id?: string
          origem?: string | null
          outros?: number
          taxas?: number
          tipo?: string | null
          updated_at?: string | null
        }
        Update: {
          competencia?: string | null
          created_at?: string | null
          custo_insumos?: number
          data?: string
          descricao?: string | null
          despesas?: number
          diarias?: number
          faturamento?: number
          id?: string
          origem?: string | null
          outros?: number
          taxas?: number
          tipo?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      caixa_fechamentos: {
        Row: {
          aberto_por: string | null
          conferido_em: string | null
          conferido_por: string | null
          created_at: string
          data: string
          dinheiro_contado: number | null
          fechado_em: string | null
          fechado_por: string | null
          fechado_por_usuario: string | null
          id: string
          nota_gestor: string | null
          observacao: string | null
          status: string
          troco_inicial: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aberto_por?: string | null
          conferido_em?: string | null
          conferido_por?: string | null
          created_at?: string
          data: string
          dinheiro_contado?: number | null
          fechado_em?: string | null
          fechado_por?: string | null
          fechado_por_usuario?: string | null
          id?: string
          nota_gestor?: string | null
          observacao?: string | null
          status?: string
          troco_inicial?: number | null
          updated_at?: string
        }
        Update: {
          aberto_por?: string | null
          conferido_em?: string | null
          conferido_por?: string | null
          created_at?: string
          data?: string
          dinheiro_contado?: number | null
          fechado_em?: string | null
          fechado_por?: string | null
          fechado_por_usuario?: string | null
          id?: string
          nota_gestor?: string | null
          observacao?: string | null
          status?: string
          troco_inicial?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      caixa_movimentos: {
        Row: {
          created_at: string
          data: string
          id: string
          motivo: string | null
          registrado_por: string | null
          registrado_por_usuario: string | null
          tipo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          id?: string
          motivo?: string | null
          registrado_por?: string | null
          registrado_por_usuario?: string | null
          tipo: string
          valor: number
        }
        Update: {
          created_at?: string
          data?: string
          id?: string
          motivo?: string | null
          registrado_por?: string | null
          registrado_por_usuario?: string | null
          tipo?: string
          valor?: number
        }
        Relationships: []
      }
      categorias_financeiras: {
        Row: {
          ativo: boolean | null
          created_at: string | null
          grupo: string | null
          id: string
          nome: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          created_at?: string | null
          grupo?: string | null
          id?: string
          nome: string
          tipo?: string
        }
        Update: {
          ativo?: boolean | null
          created_at?: string | null
          grupo?: string | null
          id?: string
          nome?: string
          tipo?: string
        }
        Relationships: []
      }
      categorias_insumo: {
        Row: {
          descricao: string | null
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          descricao?: string | null
          id?: string
          nome: string
        }
        Update: {
          descricao?: string | null
          id?: string
          nome?: string
        }
        Relationships: []
      }
      categorias_produto: {
        Row: {
          descricao: string | null
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          descricao?: string | null
          id?: string
          nome: string
        }
        Update: {
          descricao?: string | null
          id?: string
          nome?: string
        }
        Relationships: []
      }
      clientes: {
        Row: {
          created_at: string | null
          documento: string | null
          email: string | null
          endereco: string | null
          id: string
          nome: string | null
          observacoes: string | null
          origem: string | null
          telefone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          documento?: string | null
          email?: string | null
          endereco?: string | null
          id?: string
          nome?: string | null
          observacoes?: string | null
          origem?: string | null
          telefone?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          documento?: string | null
          email?: string | null
          endereco?: string | null
          id?: string
          nome?: string | null
          observacoes?: string | null
          origem?: string | null
          telefone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      cmv_status_motivos: {
        Row: {
          codigo: string
          criado_em: string
          descricao: string | null
          id: string
          origem: string
          pedido_id: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          criado_em?: string
          descricao?: string | null
          id?: string
          origem?: string
          pedido_id: string
        }
        Update: {
          codigo?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          origem?: string
          pedido_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cmv_status_motivos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cmv_status_motivos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      colaboradores: {
        Row: {
          ativo: boolean
          chave_pix: string | null
          cor: string | null
          created_at: string
          dia_pagamento: number | null
          dia_semana_pagamento: number | null
          funcao: string | null
          id: string
          nome: string
          observacoes: string | null
          pagamento_frequencia: string
          salario_mensal: number | null
          telefone: string | null
          updated_at: string
          valor_diaria: number | null
          vinculo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          chave_pix?: string | null
          cor?: string | null
          created_at?: string
          dia_pagamento?: number | null
          dia_semana_pagamento?: number | null
          funcao?: string | null
          id?: string
          nome: string
          observacoes?: string | null
          pagamento_frequencia?: string
          salario_mensal?: number | null
          telefone?: string | null
          updated_at?: string
          valor_diaria?: number | null
          vinculo?: string
        }
        Update: {
          ativo?: boolean
          chave_pix?: string | null
          cor?: string | null
          created_at?: string
          dia_pagamento?: number | null
          dia_semana_pagamento?: number | null
          funcao?: string | null
          id?: string
          nome?: string
          observacoes?: string | null
          pagamento_frequencia?: string
          salario_mensal?: number | null
          telefone?: string | null
          updated_at?: string
          valor_diaria?: number | null
          vinculo?: string
        }
        Relationships: []
      }
      config_periodo_tabelas: {
        Row: {
          descricao: string | null
          modo: string
          tabela: string
        }
        ComputedFields: never
        Insert: {
          descricao?: string | null
          modo: string
          tabela: string
        }
        Update: {
          descricao?: string | null
          modo?: string
          tabela?: string
        }
        Relationships: []
      }
      configuracoes: {
        Row: {
          chave: string
          descricao: string | null
          id: string
          updated_at: string | null
          valor: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          chave: string
          descricao?: string | null
          id?: string
          updated_at?: string | null
          valor: NonNullable<Json>
        }
        Update: {
          chave?: string
          descricao?: string | null
          id?: string
          updated_at?: string | null
          valor?: NonNullable<Json>
        }
        Relationships: []
      }
      contas_a_pagar: {
        Row: {
          categoria: string | null
          colaborador_id: string | null
          competencia: string | null
          conta_bancaria_id: string | null
          created_at: string | null
          data_emissao: string | null
          data_pagamento: string | null
          data_vencimento: string
          descricao: string
          extrato_id: string | null
          forma_pagamento: string | null
          fornecedor_id: string | null
          id: string
          linha_digitavel: string | null
          nf_entrada_id: string | null
          observacoes: string | null
          origem: string | null
          pago_automaticamente: boolean
          plano_custo_id: string | null
          ref_externa: string | null
          status: string
          updated_at: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          colaborador_id?: string | null
          competencia?: string | null
          conta_bancaria_id?: string | null
          created_at?: string | null
          data_emissao?: string | null
          data_pagamento?: string | null
          data_vencimento: string
          descricao: string
          extrato_id?: string | null
          forma_pagamento?: string | null
          fornecedor_id?: string | null
          id?: string
          linha_digitavel?: string | null
          nf_entrada_id?: string | null
          observacoes?: string | null
          origem?: string | null
          pago_automaticamente?: boolean
          plano_custo_id?: string | null
          ref_externa?: string | null
          status?: string
          updated_at?: string | null
          valor: number
        }
        Update: {
          categoria?: string | null
          colaborador_id?: string | null
          competencia?: string | null
          conta_bancaria_id?: string | null
          created_at?: string | null
          data_emissao?: string | null
          data_pagamento?: string | null
          data_vencimento?: string
          descricao?: string
          extrato_id?: string | null
          forma_pagamento?: string | null
          fornecedor_id?: string | null
          id?: string
          linha_digitavel?: string | null
          nf_entrada_id?: string | null
          observacoes?: string | null
          origem?: string | null
          pago_automaticamente?: boolean
          plano_custo_id?: string | null
          ref_externa?: string | null
          status?: string
          updated_at?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "contas_a_pagar_colaborador_fk"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_conta_bancaria_id_fkey"
            columns: ["conta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_extrato_id_fkey"
            columns: ["extrato_id"]
            isOneToOne: false
            referencedRelation: "extrato_bancario"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "nf_entrada"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_entrada_atual"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_pendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_plano_custo_id_fkey"
            columns: ["plano_custo_id"]
            isOneToOne: false
            referencedRelation: "plano_custos_fixos"
            referencedColumns: ["id"]
          },
        ]
      }
      contas_a_receber: {
        Row: {
          categoria: string | null
          cliente: string | null
          competencia: string | null
          conta_bancaria_id: string | null
          created_at: string | null
          data_emissao: string | null
          data_recebimento: string | null
          data_vencimento: string
          descricao: string
          forma_recebimento: string | null
          id: string
          observacoes: string | null
          pedido_id: string | null
          status: string
          updated_at: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          cliente?: string | null
          competencia?: string | null
          conta_bancaria_id?: string | null
          created_at?: string | null
          data_emissao?: string | null
          data_recebimento?: string | null
          data_vencimento: string
          descricao: string
          forma_recebimento?: string | null
          id?: string
          observacoes?: string | null
          pedido_id?: string | null
          status?: string
          updated_at?: string | null
          valor: number
        }
        Update: {
          categoria?: string | null
          cliente?: string | null
          competencia?: string | null
          conta_bancaria_id?: string | null
          created_at?: string | null
          data_emissao?: string | null
          data_recebimento?: string | null
          data_vencimento?: string
          descricao?: string
          forma_recebimento?: string | null
          id?: string
          observacoes?: string | null
          pedido_id?: string | null
          status?: string
          updated_at?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "contas_a_receber_conta_bancaria_id_fkey"
            columns: ["conta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_receber_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_receber_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      contas_bancarias: {
        Row: {
          agencia: string | null
          ativo: boolean
          banco: string | null
          created_at: string | null
          id: string
          nome: string
          numero: string | null
          observacoes: string | null
          pessoal: boolean
          pluggy_account_id: string | null
          pluggy_item_id: string | null
          saldo_atual: number | null
          saldo_atualizado_em: string | null
          saldo_inicial: number
          tipo: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          agencia?: string | null
          ativo?: boolean
          banco?: string | null
          created_at?: string | null
          id?: string
          nome: string
          numero?: string | null
          observacoes?: string | null
          pessoal?: boolean
          pluggy_account_id?: string | null
          pluggy_item_id?: string | null
          saldo_atual?: number | null
          saldo_atualizado_em?: string | null
          saldo_inicial?: number
          tipo?: string | null
          updated_at?: string | null
        }
        Update: {
          agencia?: string | null
          ativo?: boolean
          banco?: string | null
          created_at?: string | null
          id?: string
          nome?: string
          numero?: string | null
          observacoes?: string | null
          pessoal?: boolean
          pluggy_account_id?: string | null
          pluggy_item_id?: string | null
          saldo_atual?: number | null
          saldo_atualizado_em?: string | null
          saldo_inicial?: number
          tipo?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      custos_fixos: {
        Row: {
          ativo: boolean | null
          categoria: string | null
          created_at: string | null
          id: string
          nome: string
          recorrencia: string | null
          updated_at: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          categoria?: string | null
          created_at?: string | null
          id?: string
          nome: string
          recorrencia?: string | null
          updated_at?: string | null
          valor: number
        }
        Update: {
          ativo?: boolean | null
          categoria?: string | null
          created_at?: string | null
          id?: string
          nome?: string
          recorrencia?: string | null
          updated_at?: string | null
          valor?: number
        }
        Relationships: []
      }
      custos_pedido: {
        Row: {
          aplica_em: string
          ativo: boolean
          categoria: string
          codigo: string | null
          created_at: string
          id: string
          nome: string
          observacao: string | null
          valor: number
          vigencia_fim: string | null
          vigencia_inicio: string
        }
        ComputedFields: never
        Insert: {
          aplica_em?: string
          ativo?: boolean
          categoria?: string
          codigo?: string | null
          created_at?: string
          id?: string
          nome: string
          observacao?: string | null
          valor?: number
          vigencia_fim?: string | null
          vigencia_inicio?: string
        }
        Update: {
          aplica_em?: string
          ativo?: boolean
          categoria?: string
          codigo?: string | null
          created_at?: string
          id?: string
          nome?: string
          observacao?: string | null
          valor?: number
          vigencia_fim?: string | null
          vigencia_inicio?: string
        }
        Relationships: []
      }
      depara_nf_insumo: {
        Row: {
          ativo: boolean
          created_at: string
          descricao_norm: string | null
          descricao_xml: string | null
          ean: string | null
          fator_conversao_nf: number
          fornecedor_id: string | null
          id: string
          insumo_id: string
          unidade_xml: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          descricao_norm?: string | null
          descricao_xml?: string | null
          ean?: string | null
          fator_conversao_nf?: number
          fornecedor_id?: string | null
          id?: string
          insumo_id: string
          unidade_xml?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          descricao_norm?: string | null
          descricao_xml?: string | null
          ean?: string | null
          fator_conversao_nf?: number
          fornecedor_id?: string | null
          id?: string
          insumo_id?: string
          unidade_xml?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "depara_nf_insumo_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "depara_nf_insumo_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "depara_nf_insumo_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "depara_nf_insumo_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "depara_nf_insumo_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "depara_nf_insumo_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos_validade: {
        Row: {
          ativo: boolean
          aviso_dias: number
          created_at: string
          emissao: string | null
          id: string
          nome: string
          numero: string | null
          observacao: string | null
          pessoa: string | null
          tipo: string
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          aviso_dias?: number
          created_at?: string
          emissao?: string | null
          id?: string
          nome: string
          numero?: string | null
          observacao?: string | null
          pessoa?: string | null
          tipo: string
          validade?: string | null
        }
        Update: {
          ativo?: boolean
          aviso_dias?: number
          created_at?: string
          emissao?: string | null
          id?: string
          nome?: string
          numero?: string | null
          observacao?: string | null
          pessoa?: string | null
          tipo?: string
          validade?: string | null
        }
        Relationships: []
      }
      producao_subreceitas: {
        Row: {
          ativo: boolean
          atualizada_em: string
          criada_em: string
          criada_por_usuario: string | null
          id: string
          insumo_produzido_id: string
          nome: string
          observacao: string | null
          rendimento_uso: number
        }
        Insert: {
          ativo?: boolean
          atualizada_em?: string
          criada_em?: string
          criada_por_usuario?: string | null
          id?: string
          insumo_produzido_id: string
          nome: string
          observacao?: string | null
          rendimento_uso: number
        }
        Update: {
          ativo?: boolean
          atualizada_em?: string
          criada_em?: string
          criada_por_usuario?: string | null
          id?: string
          insumo_produzido_id?: string
          nome?: string
          observacao?: string | null
          rendimento_uso?: number
        }
        Relationships: [
          {
            foreignKeyName: "producao_subreceitas_insumo_produzido_id_fkey"
            columns: ["insumo_produzido_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
        ]
      }
      producao_subreceita_insumos: {
        Row: {
          id: string
          insumo_id: string
          quantidade_uso: number
          subreceita_id: string
        }
        Insert: {
          id?: string
          insumo_id: string
          quantidade_uso: number
          subreceita_id: string
        }
        Update: {
          id?: string
          insumo_id?: string
          quantidade_uso?: number
          subreceita_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "producao_subreceita_insumos_subreceita_id_fkey"
            columns: ["subreceita_id"]
            isOneToOne: false
            referencedRelation: "producao_subreceitas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producao_subreceita_insumos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
        ]
      }
      producoes: {
        Row: {
          creditado_uso: number
          criada_em: string
          criada_por_usuario: string | null
          custo_total: number | null
          custo_unit_uso: number | null
          id: string
          insumo_produzido_id: string
          itens: number
          itens_sem_custo: number
          lotes: number
          observacao: string | null
          rendimento_esperado_uso: number
          rendimento_real_uso: number | null
          responsavel: string | null
          subreceita_id: string
        }
        Insert: {
          creditado_uso: number
          criada_em?: string
          criada_por_usuario?: string | null
          custo_total?: number | null
          custo_unit_uso?: number | null
          id: string
          insumo_produzido_id: string
          itens?: number
          itens_sem_custo?: number
          lotes: number
          observacao?: string | null
          rendimento_esperado_uso: number
          rendimento_real_uso?: number | null
          responsavel?: string | null
          subreceita_id: string
        }
        Update: {
          creditado_uso?: number
          criada_em?: string
          criada_por_usuario?: string | null
          custo_total?: number | null
          custo_unit_uso?: number | null
          id?: string
          insumo_produzido_id?: string
          itens?: number
          itens_sem_custo?: number
          lotes?: number
          observacao?: string | null
          rendimento_esperado_uso?: number
          rendimento_real_uso?: number | null
          responsavel?: string | null
          subreceita_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "producoes_subreceita_id_fkey"
            columns: ["subreceita_id"]
            isOneToOne: false
            referencedRelation: "producao_subreceitas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producoes_insumo_produzido_id_fkey"
            columns: ["insumo_produzido_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
        ]
      }
      entradas_rapidas: {
        Row: {
          criada_em: string
          criada_por_usuario: string | null
          fornecedor: string | null
          fornecedor_id: string | null
          id: string
          itens: number
          itens_sem_valor: number
          observacao: string | null
          responsavel: string | null
          valor_total: number
        }
        Insert: {
          criada_em?: string
          criada_por_usuario?: string | null
          fornecedor?: string | null
          fornecedor_id?: string | null
          id: string
          itens?: number
          itens_sem_valor?: number
          observacao?: string | null
          responsavel?: string | null
          valor_total?: number
        }
        Update: {
          criada_em?: string
          criada_por_usuario?: string | null
          fornecedor?: string | null
          fornecedor_id?: string | null
          id?: string
          itens?: number
          itens_sem_valor?: number
          observacao?: string | null
          responsavel?: string | null
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "entradas_rapidas_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      entregas: {
        Row: {
          ajuste_manual: boolean
          bairro: string | null
          canal: string | null
          colaborador_id: string | null
          coletado_em: string | null
          created_at: string
          data: string
          distancia_km: number | null
          entregador_foody: string | null
          entregue_em: string | null
          foody_pedido_id: string | null
          id: string
          numero_pedido: string | null
          observacao: string | null
          origem: string
          pagamento_id: string | null
          quem_entregou: string
          registrado_por: string | null
          registrado_por_usuario: string | null
          taxa_cobrada: number | null
          updated_at: string
          valor_pago: number | null
        }
        ComputedFields: never
        Insert: {
          ajuste_manual?: boolean
          bairro?: string | null
          canal?: string | null
          colaborador_id?: string | null
          coletado_em?: string | null
          created_at?: string
          data: string
          distancia_km?: number | null
          entregador_foody?: string | null
          entregue_em?: string | null
          foody_pedido_id?: string | null
          id?: string
          numero_pedido?: string | null
          observacao?: string | null
          origem?: string
          pagamento_id?: string | null
          quem_entregou?: string
          registrado_por?: string | null
          registrado_por_usuario?: string | null
          taxa_cobrada?: number | null
          updated_at?: string
          valor_pago?: number | null
        }
        Update: {
          ajuste_manual?: boolean
          bairro?: string | null
          canal?: string | null
          colaborador_id?: string | null
          coletado_em?: string | null
          created_at?: string
          data?: string
          distancia_km?: number | null
          entregador_foody?: string | null
          entregue_em?: string | null
          foody_pedido_id?: string | null
          id?: string
          numero_pedido?: string | null
          observacao?: string | null
          origem?: string
          pagamento_id?: string | null
          quem_entregou?: string
          registrado_por?: string | null
          registrado_por_usuario?: string | null
          taxa_cobrada?: number | null
          updated_at?: string
          valor_pago?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "entregas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_pagamento_id_fkey"
            columns: ["pagamento_id"]
            isOneToOne: false
            referencedRelation: "pagamentos_equipe"
            referencedColumns: ["id"]
          },
        ]
      }
      entregas_config: {
        Row: {
          id: number
          loja_lat: number | null
          loja_lng: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          loja_lat?: number | null
          loja_lng?: number | null
          updated_at?: string
        }
        Update: {
          id?: number
          loja_lat?: number | null
          loja_lng?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      taxas_bairro: {
        Row: {
          id: string
          bairro: string
          bairro_norm: string
          km_referencia: number | null
          taxa_cliente: number
          taxa_entregador: number
          ativo: boolean
          observacao: string | null
          created_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          bairro: string
          km_referencia?: number | null
          taxa_cliente?: number
          taxa_entregador?: number
          ativo?: boolean
          observacao?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          bairro?: string
          km_referencia?: number | null
          taxa_cliente?: number
          taxa_entregador?: number
          ativo?: boolean
          observacao?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      entregas_regras: {
        Row: {
          bairros: NonNullable<Json>
          colaborador_id: string
          created_at: string
          diaria: number
          faixas_km: NonNullable<Json>
          id: string
          modo: string
          observacao: string | null
          updated_at: string
          valor_entrega: number | null
          valor_padrao: number | null
          vigente_desde: string
        }
        ComputedFields: never
        Insert: {
          bairros?: NonNullable<Json>
          colaborador_id: string
          created_at?: string
          diaria?: number
          faixas_km?: NonNullable<Json>
          id?: string
          modo?: string
          observacao?: string | null
          updated_at?: string
          valor_entrega?: number | null
          valor_padrao?: number | null
          vigente_desde?: string
        }
        Update: {
          bairros?: NonNullable<Json>
          colaborador_id?: string
          created_at?: string
          diaria?: number
          faixas_km?: NonNullable<Json>
          id?: string
          modo?: string
          observacao?: string | null
          updated_at?: string
          valor_entrega?: number | null
          valor_padrao?: number | null
          vigente_desde?: string
        }
        Relationships: [
          {
            foreignKeyName: "entregas_regras_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      equipamentos_frio: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          modo: string
          nome: string
          ordem: number
          temp_max: number | null
          temp_min: number | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          modo?: string
          nome: string
          ordem?: number
          temp_max?: number | null
          temp_min?: number | null
          tipo: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          modo?: string
          nome?: string
          ordem?: number
          temp_max?: number | null
          temp_min?: number | null
          tipo?: string
        }
        Relationships: []
      }
      escala: {
        Row: {
          colaborador_id: string
          created_at: string
          data: string
          hora_fim: string | null
          hora_inicio: string | null
          id: string
          observacao: string | null
          pagamento_id: string | null
          status: string
          turno: string
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          colaborador_id: string
          created_at?: string
          data: string
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          observacao?: string | null
          pagamento_id?: string | null
          status?: string
          turno?: string
          valor?: number | null
        }
        Update: {
          colaborador_id?: string
          created_at?: string
          data?: string
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          observacao?: string | null
          pagamento_id?: string | null
          status?: string
          turno?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "escala_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala_pagamento_fk"
            columns: ["pagamento_id"]
            isOneToOne: false
            referencedRelation: "pagamentos_equipe"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_perdas: {
        Row: {
          created_at: string
          estornada_em: string | null
          estornada_por_usuario: string | null
          id: string
          insumo_id: string | null
          itens_sem_custo: number
          motivo: string
          motivo_estorno: string | null
          observacao: string | null
          ocorrida_em: string
          produto_id: string | null
          quantidade: number
          registrado_por: string | null
          registrado_por_usuario: string | null
          tipo_item: string
          unidade: string
          valor_custo: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          estornada_em?: string | null
          estornada_por_usuario?: string | null
          id?: string
          insumo_id?: string | null
          itens_sem_custo?: number
          motivo: string
          motivo_estorno?: string | null
          observacao?: string | null
          ocorrida_em?: string
          produto_id?: string | null
          quantidade: number
          registrado_por?: string | null
          registrado_por_usuario?: string | null
          tipo_item: string
          unidade: string
          valor_custo?: number | null
        }
        Update: {
          created_at?: string
          estornada_em?: string | null
          estornada_por_usuario?: string | null
          id?: string
          insumo_id?: string | null
          itens_sem_custo?: number
          motivo?: string
          motivo_estorno?: string | null
          observacao?: string | null
          ocorrida_em?: string
          produto_id?: string | null
          quantidade?: number
          registrado_por?: string | null
          registrado_por_usuario?: string | null
          tipo_item?: string
          unidade?: string
          valor_custo?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "estoque_perdas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_perdas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_perdas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_perdas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_perdas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_perdas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_perdas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_composto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "estoque_perdas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "estoque_perdas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_fichas_desatualizadas"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "estoque_perdas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_margem_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "estoque_perdas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_pendencias_custo"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "estoque_perdas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_plano_cardapio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_perdas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "vw_cmv_produtos"
            referencedColumns: ["produto_id"]
          },
        ]
      }
      extrato_bancario: {
        Row: {
          categoria: string | null
          categoria_pluggy: string | null
          competencia: string | null
          confirmado: boolean
          conta_bancaria_id: string | null
          data: string
          descricao: string | null
          grupo: string | null
          id: string
          importado_em: string
          origem_classificacao: string | null
          par_id: string | null
          payload: Json | null
          pluggy_tx_id: string
          saldo_apos: number | null
          status: string | null
          tipo: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          categoria_pluggy?: string | null
          competencia?: string | null
          confirmado?: boolean
          conta_bancaria_id?: string | null
          data: string
          descricao?: string | null
          grupo?: string | null
          id?: string
          importado_em?: string
          origem_classificacao?: string | null
          par_id?: string | null
          payload?: Json | null
          pluggy_tx_id: string
          saldo_apos?: number | null
          status?: string | null
          tipo?: string | null
          valor: number
        }
        Update: {
          categoria?: string | null
          categoria_pluggy?: string | null
          competencia?: string | null
          confirmado?: boolean
          conta_bancaria_id?: string | null
          data?: string
          descricao?: string | null
          grupo?: string | null
          id?: string
          importado_em?: string
          origem_classificacao?: string | null
          par_id?: string | null
          payload?: Json | null
          pluggy_tx_id?: string
          saldo_apos?: number | null
          status?: string | null
          tipo?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "extrato_bancario_conta_bancaria_id_fkey"
            columns: ["conta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
        ]
      }
      fechamentos_diarios: {
        Row: {
          caixa_apos: number | null
          competencia: string | null
          created_at: string | null
          custo_fixo_dia: number | null
          custo_insumos: number | null
          data: string
          faturamento_bruto: number | null
          id: string
          lucro_bruto: number | null
          observacoes: string | null
          pedidos_direto: number | null
          pedidos_ifood: number | null
          pedidos_outros: number | null
          taxas_plataforma: number | null
          total_pedidos: number | null
        }
        ComputedFields: never
        Insert: {
          caixa_apos?: number | null
          competencia?: string | null
          created_at?: string | null
          custo_fixo_dia?: number | null
          custo_insumos?: number | null
          data: string
          faturamento_bruto?: number | null
          id?: string
          lucro_bruto?: number | null
          observacoes?: string | null
          pedidos_direto?: number | null
          pedidos_ifood?: number | null
          pedidos_outros?: number | null
          taxas_plataforma?: number | null
          total_pedidos?: number | null
        }
        Update: {
          caixa_apos?: number | null
          competencia?: string | null
          created_at?: string | null
          custo_fixo_dia?: number | null
          custo_insumos?: number | null
          data?: string
          faturamento_bruto?: number | null
          id?: string
          lucro_bruto?: number | null
          observacoes?: string | null
          pedidos_direto?: number | null
          pedidos_ifood?: number | null
          pedidos_outros?: number | null
          taxas_plataforma?: number | null
          total_pedidos?: number | null
        }
        Relationships: []
      }
      fichas_tecnicas: {
        Row: {
          id: string
          insumo_id: string | null
          modo_preparo: string | null
          ordem: number | null
          produto_componente_id: string | null
          produto_id: string
          quantidade: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          insumo_id?: string | null
          modo_preparo?: string | null
          ordem?: number | null
          produto_componente_id?: string | null
          produto_id: string
          quantidade: number
        }
        Update: {
          id?: string
          insumo_id?: string | null
          modo_preparo?: string | null
          ordem?: number | null
          produto_componente_id?: string | null
          produto_id?: string
          quantidade?: number
        }
        Relationships: [
          {
            foreignKeyName: "fichas_tecnicas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_composto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_fichas_desatualizadas"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_margem_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_pendencias_custo"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_plano_cardapio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "vw_cmv_produtos"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_composto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_fichas_desatualizadas"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_margem_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_pendencias_custo"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_plano_cardapio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_tecnicas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "vw_cmv_produtos"
            referencedColumns: ["produto_id"]
          },
        ]
      }
      foody_entregadores: {
        Row: {
          colaborador_id: string
          created_at: string
          entregador_id_foody: string | null
          id: string
          nome_foody: string
          nome_norm: string | null
        }
        ComputedFields: never
        Insert: {
          colaborador_id: string
          created_at?: string
          entregador_id_foody?: string | null
          id?: string
          nome_foody: string
          nome_norm?: never
        }
        Update: {
          colaborador_id?: string
          created_at?: string
          entregador_id_foody?: string | null
          id?: string
          nome_foody?: string
          nome_norm?: never
        }
        Relationships: [
          {
            foreignKeyName: "foody_entregadores_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      foody_eventos: {
        Row: {
          bairro: string | null
          canal: string | null
          chave: string
          cidade: string | null
          colaborador_id: string | null
          distancia_km: number | null
          entrega_externa: string | null
          entrega_id: string | null
          entregador_id_foody: string | null
          entregador_nome: string | null
          evento_em: string | null
          id: string
          numero_pedido: string | null
          payload: NonNullable<Json>
          pedido_display: string | null
          pedido_externo: string | null
          processado_em: string | null
          recebido_em: string
          resultado: string | null
          status: string
          taxa_entrega: number | null
          tipo_evento: string | null
          valor_logistica: number | null
        }
        ComputedFields: never
        Insert: {
          bairro?: string | null
          canal?: string | null
          chave: string
          cidade?: string | null
          colaborador_id?: string | null
          distancia_km?: number | null
          entrega_externa?: string | null
          entrega_id?: string | null
          entregador_id_foody?: string | null
          entregador_nome?: string | null
          evento_em?: string | null
          id?: string
          numero_pedido?: string | null
          payload?: NonNullable<Json>
          pedido_display?: string | null
          pedido_externo?: string | null
          processado_em?: string | null
          recebido_em?: string
          resultado?: string | null
          status?: string
          taxa_entrega?: number | null
          tipo_evento?: string | null
          valor_logistica?: number | null
        }
        Update: {
          bairro?: string | null
          canal?: string | null
          chave?: string
          cidade?: string | null
          colaborador_id?: string | null
          distancia_km?: number | null
          entrega_externa?: string | null
          entrega_id?: string | null
          entregador_id_foody?: string | null
          entregador_nome?: string | null
          evento_em?: string | null
          id?: string
          numero_pedido?: string | null
          payload?: NonNullable<Json>
          pedido_display?: string | null
          pedido_externo?: string | null
          processado_em?: string | null
          recebido_em?: string
          resultado?: string | null
          status?: string
          taxa_entrega?: number | null
          tipo_evento?: string | null
          valor_logistica?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "foody_eventos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "foody_eventos_entrega_id_fkey"
            columns: ["entrega_id"]
            isOneToOne: false
            referencedRelation: "entregas"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedores: {
        Row: {
          ativo: boolean | null
          cnpj: string | null
          contato: string | null
          created_at: string | null
          email: string | null
          endereco: string | null
          id: string
          nome: string
          observacoes: string | null
          telefone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          cnpj?: string | null
          contato?: string | null
          created_at?: string | null
          email?: string | null
          endereco?: string | null
          id?: string
          nome: string
          observacoes?: string | null
          telefone?: string | null
          updated_at?: string | null
        }
        Update: {
          ativo?: boolean | null
          cnpj?: string | null
          contato?: string | null
          created_at?: string | null
          email?: string | null
          endereco?: string | null
          id?: string
          nome?: string
          observacoes?: string | null
          telefone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      historico_precos: {
        Row: {
          competencia: string | null
          data_registro: string | null
          fonte: string | null
          id: string
          insumo_id: string
          preco_anterior: number | null
          preco_novo: number
          variacao_pct: number | null
        }
        ComputedFields: never
        Insert: {
          competencia?: string | null
          data_registro?: string | null
          fonte?: string | null
          id?: string
          insumo_id: string
          preco_anterior?: number | null
          preco_novo: number
          variacao_pct?: number | null
        }
        Update: {
          competencia?: string | null
          data_registro?: string | null
          fonte?: string | null
          id?: string
          insumo_id?: string
          preco_anterior?: number | null
          preco_novo?: number
          variacao_pct?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
        ]
      }
      insumo_codigos: {
        Row: {
          codigo: string
          created_by: string | null
          criado_em: string
          descricao_embalagem: string | null
          fator: number
          id: string
          insumo_id: string
          origem: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          created_by?: string | null
          criado_em?: string
          descricao_embalagem?: string | null
          fator?: number
          id?: string
          insumo_id: string
          origem?: string
          tipo?: string
        }
        Update: {
          codigo?: string
          created_by?: string | null
          criado_em?: string
          descricao_embalagem?: string | null
          fator?: number
          id?: string
          insumo_id?: string
          origem?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "insumo_codigos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_codigos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_codigos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_codigos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_codigos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
        ]
      }
      insumos: {
        Row: {
          ativo: boolean | null
          categoria_id: string | null
          codigo_barras: string | null
          codigo_interno: string | null
          created_at: string | null
          custo_unitario: number | null
          ean13: string | null
          estoque_atual: number | null
          estoque_minimo: number | null
          fator_conversao: number
          fornecedor_principal_id: string | null
          id: string
          nome: string
          unidade_compra: string
          unidade_uso: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          categoria_id?: string | null
          codigo_barras?: string | null
          codigo_interno?: string | null
          created_at?: string | null
          custo_unitario?: number | null
          ean13?: string | null
          estoque_atual?: number | null
          estoque_minimo?: number | null
          fator_conversao?: number
          fornecedor_principal_id?: string | null
          id?: string
          nome: string
          unidade_compra: string
          unidade_uso: string
          updated_at?: string | null
        }
        Update: {
          ativo?: boolean | null
          categoria_id?: string | null
          codigo_barras?: string | null
          codigo_interno?: string | null
          created_at?: string | null
          custo_unitario?: number | null
          ean13?: string | null
          estoque_atual?: number | null
          estoque_minimo?: number | null
          fator_conversao?: number
          fornecedor_principal_id?: string | null
          id?: string
          nome?: string
          unidade_compra?: string
          unidade_uso?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "insumos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias_insumo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumos_fornecedor_principal_id_fkey"
            columns: ["fornecedor_principal_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      inventario_itens: {
        Row: {
          contado_em: string | null
          contado_por: string | null
          contado_por_usuario: string | null
          custo_unitario: number
          diferenca: number | null
          estoque_teorico: number
          exige_recontagem: boolean
          fator: number
          id: string
          insumo_id: string
          observacao: string | null
          qtd_contada: number | null
          recontagem: number | null
          sessao_id: string
          teorico_em: string | null
        }
        ComputedFields: never
        Insert: {
          contado_em?: string | null
          contado_por?: string | null
          contado_por_usuario?: string | null
          custo_unitario?: number
          diferenca?: never
          estoque_teorico: number
          exige_recontagem?: boolean
          fator?: number
          id?: string
          insumo_id: string
          observacao?: string | null
          qtd_contada?: number | null
          recontagem?: number | null
          sessao_id: string
          teorico_em?: string | null
        }
        Update: {
          contado_em?: string | null
          contado_por?: string | null
          contado_por_usuario?: string | null
          custo_unitario?: number
          diferenca?: never
          estoque_teorico?: number
          exige_recontagem?: boolean
          fator?: number
          id?: string
          insumo_id?: string
          observacao?: string | null
          qtd_contada?: number | null
          recontagem?: number | null
          sessao_id?: string
          teorico_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_sessao_id_fkey"
            columns: ["sessao_id"]
            isOneToOne: false
            referencedRelation: "inventario_sessoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_sessao_id_fkey"
            columns: ["sessao_id"]
            isOneToOne: false
            referencedRelation: "v_inventario_aberto"
            referencedColumns: ["sessao_id"]
          },
        ]
      }
      inventario_sessoes: {
        Row: {
          aberta_em: string
          aberta_por: string
          aberta_por_usuario: string | null
          acuracia_pct: number | null
          confirmada_em: string | null
          confirmada_por: string | null
          confirmada_por_usuario: string | null
          descricao: string | null
          filtro: string | null
          id: string
          itens_contados: number
          itens_divergentes: number
          justificativa: string | null
          status: string
          tipo: string
          total_itens: number
          valor_divergencia: number | null
        }
        ComputedFields: never
        Insert: {
          aberta_em?: string
          aberta_por?: string
          aberta_por_usuario?: string | null
          acuracia_pct?: number | null
          confirmada_em?: string | null
          confirmada_por?: string | null
          confirmada_por_usuario?: string | null
          descricao?: string | null
          filtro?: string | null
          id?: string
          itens_contados?: number
          itens_divergentes?: number
          justificativa?: string | null
          status?: string
          tipo: string
          total_itens?: number
          valor_divergencia?: number | null
        }
        Update: {
          aberta_em?: string
          aberta_por?: string
          aberta_por_usuario?: string | null
          acuracia_pct?: number | null
          confirmada_em?: string | null
          confirmada_por?: string | null
          confirmada_por_usuario?: string | null
          descricao?: string | null
          filtro?: string | null
          id?: string
          itens_contados?: number
          itens_divergentes?: number
          justificativa?: string | null
          status?: string
          tipo?: string
          total_itens?: number
          valor_divergencia?: number | null
        }
        Relationships: []
      }
      itens_lista_compras: {
        Row: {
          comprado: boolean | null
          custo_estimado: number | null
          id: string
          insumo_id: string
          lista_id: string
          quantidade_ajustada: number | null
          quantidade_sugerida: number
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          comprado?: boolean | null
          custo_estimado?: number | null
          id?: string
          insumo_id: string
          lista_id: string
          quantidade_ajustada?: number | null
          quantidade_sugerida: number
          unidade?: string | null
        }
        Update: {
          comprado?: boolean | null
          custo_estimado?: number | null
          id?: string
          insumo_id?: string
          lista_id?: string
          quantidade_ajustada?: number | null
          quantidade_sugerida?: number
          unidade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "itens_lista_compras_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_lista_compras_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_lista_compras_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_lista_compras_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_lista_compras_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_lista_compras_lista_id_fkey"
            columns: ["lista_id"]
            isOneToOne: false
            referencedRelation: "listas_compras"
            referencedColumns: ["id"]
          },
        ]
      }
      itens_nota_fiscal: {
        Row: {
          fator_entrada: number | null
          id: string
          insumo_id: string
          nota_fiscal_id: string
          quantidade: number
          quantidade_entrada: number | null
          unidade_entrada: string | null
          valor_total: number
          valor_unitario: number
        }
        ComputedFields: never
        Insert: {
          fator_entrada?: number | null
          id?: string
          insumo_id: string
          nota_fiscal_id: string
          quantidade: number
          quantidade_entrada?: number | null
          unidade_entrada?: string | null
          valor_total: number
          valor_unitario: number
        }
        Update: {
          fator_entrada?: number | null
          id?: string
          insumo_id?: string
          nota_fiscal_id?: string
          quantidade?: number
          quantidade_entrada?: number | null
          unidade_entrada?: string | null
          valor_total?: number
          valor_unitario?: number
        }
        Relationships: [
          {
            foreignKeyName: "itens_nota_fiscal_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_nota_fiscal_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_nota_fiscal_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_nota_fiscal_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_nota_fiscal_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_nota_fiscal_nota_fiscal_id_fkey"
            columns: ["nota_fiscal_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_nota_fiscal_nota_fiscal_id_fkey"
            columns: ["nota_fiscal_id"]
            isOneToOne: false
            referencedRelation: "v_notas_fiscais_atual"
            referencedColumns: ["id"]
          },
        ]
      }
      itens_pedido: {
        Row: {
          cmv_total_snapshot: number | null
          cmv_unitario_snapshot: number | null
          cobertura_pct_snapshot: number | null
          custo_confiavel_snapshot: boolean | null
          id: string
          observacoes: string | null
          pedido_id: string
          preco_total: number
          preco_unitario: number
          produto_id: string
          quantidade: number
          recipe_version_id: string | null
        }
        ComputedFields: never
        Insert: {
          cmv_total_snapshot?: number | null
          cmv_unitario_snapshot?: number | null
          cobertura_pct_snapshot?: number | null
          custo_confiavel_snapshot?: boolean | null
          id?: string
          observacoes?: string | null
          pedido_id: string
          preco_total: number
          preco_unitario: number
          produto_id: string
          quantidade?: number
          recipe_version_id?: string | null
        }
        Update: {
          cmv_total_snapshot?: number | null
          cmv_unitario_snapshot?: number | null
          cobertura_pct_snapshot?: number | null
          custo_confiavel_snapshot?: boolean | null
          id?: string
          observacoes?: string | null
          pedido_id?: string
          preco_total?: number
          preco_unitario?: number
          produto_id?: string
          quantidade?: number
          recipe_version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "itens_pedido_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_pedido_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_pedido"
            referencedColumns: ["pedido_id"]
          },
          {
            foreignKeyName: "itens_pedido_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_pedido_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_composto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "itens_pedido_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "itens_pedido_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_fichas_desatualizadas"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "itens_pedido_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_margem_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "itens_pedido_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_pendencias_custo"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "itens_pedido_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_plano_cardapio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_pedido_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "vw_cmv_produtos"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "itens_pedido_recipe_version_id_fkey"
            columns: ["recipe_version_id"]
            isOneToOne: false
            referencedRelation: "recipe_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      itens_pedido_compra: {
        Row: {
          descricao: string
          id: string
          insumo_id: string | null
          ordem: number
          pedido_id: string
          preco_estimado: number | null
          quantidade: number
          quantidade_recebida: number | null
          quantidade_uso: number | null
          unidade: string | null
        }
        ComputedFields: never
        Insert: {
          descricao: string
          id?: string
          insumo_id?: string | null
          ordem?: number
          pedido_id: string
          preco_estimado?: number | null
          quantidade: number
          quantidade_recebida?: number | null
          quantidade_uso?: number | null
          unidade?: string | null
        }
        Update: {
          descricao?: string
          id?: string
          insumo_id?: string | null
          ordem?: number
          pedido_id?: string
          preco_estimado?: number | null
          quantidade?: number
          quantidade_recebida?: number | null
          quantidade_uso?: number | null
          unidade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "itens_pedido_compra_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_pedido_compra_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_pedido_compra_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_pedido_compra_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_pedido_compra_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "itens_pedido_compra_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_compra"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamentos: {
        Row: {
          categoria_id: string | null
          competencia: string | null
          created_at: string | null
          data_competencia: string | null
          data_pagamento: string | null
          data_vencimento: string | null
          descricao: string
          fornecedor_id: string | null
          id: string
          observacoes: string | null
          origem: string | null
          referencia_id: string | null
          status: string | null
          tipo: string
          updated_at: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          categoria_id?: string | null
          competencia?: string | null
          created_at?: string | null
          data_competencia?: string | null
          data_pagamento?: string | null
          data_vencimento?: string | null
          descricao: string
          fornecedor_id?: string | null
          id?: string
          observacoes?: string | null
          origem?: string | null
          referencia_id?: string | null
          status?: string | null
          tipo?: string
          updated_at?: string | null
          valor?: number
        }
        Update: {
          categoria_id?: string | null
          competencia?: string | null
          created_at?: string | null
          data_competencia?: string | null
          data_pagamento?: string | null
          data_vencimento?: string | null
          descricao?: string
          fornecedor_id?: string | null
          id?: string
          observacoes?: string | null
          origem?: string | null
          referencia_id?: string | null
          status?: string | null
          tipo?: string
          updated_at?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias_financeiras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      leituras_temperatura: {
        Row: {
          acao_corretiva: string | null
          data: string
          equipamento_id: string
          faixa_max: number | null
          faixa_min: number | null
          feito_por: string
          feito_por_usuario: string | null
          fora_faixa: boolean
          id: string
          registrado_em: string
          turno: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          acao_corretiva?: string | null
          data: string
          equipamento_id: string
          faixa_max?: number | null
          faixa_min?: number | null
          feito_por: string
          feito_por_usuario?: string | null
          fora_faixa?: boolean
          id?: string
          registrado_em?: string
          turno: string
          valor: number
        }
        Update: {
          acao_corretiva?: string | null
          data?: string
          equipamento_id?: string
          faixa_max?: number | null
          faixa_min?: number | null
          feito_por?: string
          feito_por_usuario?: string | null
          fora_faixa?: boolean
          id?: string
          registrado_em?: string
          turno?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "leituras_temperatura_equipamento_id_fkey"
            columns: ["equipamento_id"]
            isOneToOne: false
            referencedRelation: "equipamentos_frio"
            referencedColumns: ["id"]
          },
        ]
      }
      limpeza_registros: {
        Row: {
          data: string
          feito_em: string
          feito_por: string
          feito_por_usuario: string | null
          id: string
          observacao: string | null
          tarefa_id: string
        }
        ComputedFields: never
        Insert: {
          data: string
          feito_em?: string
          feito_por: string
          feito_por_usuario?: string | null
          id?: string
          observacao?: string | null
          tarefa_id: string
        }
        Update: {
          data?: string
          feito_em?: string
          feito_por?: string
          feito_por_usuario?: string | null
          id?: string
          observacao?: string | null
          tarefa_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "limpeza_registros_tarefa_id_fkey"
            columns: ["tarefa_id"]
            isOneToOne: false
            referencedRelation: "limpeza_tarefas"
            referencedColumns: ["id"]
          },
        ]
      }
      limpeza_tarefas: {
        Row: {
          area: string
          ativo: boolean
          created_at: string
          frequencia: string
          id: string
          instrucao: string | null
          nome: string
          ordem: number
        }
        ComputedFields: never
        Insert: {
          area: string
          ativo?: boolean
          created_at?: string
          frequencia: string
          id?: string
          instrucao?: string | null
          nome: string
          ordem?: number
        }
        Update: {
          area?: string
          ativo?: boolean
          created_at?: string
          frequencia?: string
          id?: string
          instrucao?: string | null
          nome?: string
          ordem?: number
        }
        Relationships: []
      }
      listas_compras: {
        Row: {
          competencia: string | null
          created_at: string | null
          data_geracao: string | null
          id: string
          observacoes: string | null
          periodo_dias: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          competencia?: string | null
          created_at?: string | null
          data_geracao?: string | null
          id?: string
          observacoes?: string | null
          periodo_dias?: number | null
          status?: string | null
        }
        Update: {
          competencia?: string | null
          created_at?: string | null
          data_geracao?: string | null
          id?: string
          observacoes?: string | null
          periodo_dias?: number | null
          status?: string | null
        }
        Relationships: []
      }
      manutencoes: {
        Row: {
          ativo: boolean
          aviso_dias: number
          created_at: string
          equipamento: string | null
          fornecedor: string | null
          id: string
          nome: string
          observacao: string | null
          periodicidade_meses: number | null
          primeira_data: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          aviso_dias?: number
          created_at?: string
          equipamento?: string | null
          fornecedor?: string | null
          id?: string
          nome: string
          observacao?: string | null
          periodicidade_meses?: number | null
          primeira_data?: string | null
        }
        Update: {
          ativo?: boolean
          aviso_dias?: number
          created_at?: string
          equipamento?: string | null
          fornecedor?: string | null
          id?: string
          nome?: string
          observacao?: string | null
          periodicidade_meses?: number | null
          primeira_data?: string | null
        }
        Relationships: []
      }
      manutencoes_registros: {
        Row: {
          created_at: string
          created_by: string | null
          custo: number | null
          data: string
          fornecedor: string | null
          id: string
          manutencao_id: string
          observacao: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          custo?: number | null
          data: string
          fornecedor?: string | null
          id?: string
          manutencao_id: string
          observacao?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          custo?: number | null
          data?: string
          fornecedor?: string | null
          id?: string
          manutencao_id?: string
          observacao?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manutencoes_registros_manutencao_id_fkey"
            columns: ["manutencao_id"]
            isOneToOne: false
            referencedRelation: "manutencoes"
            referencedColumns: ["id"]
          },
        ]
      }
      metas_diarias: {
        Row: {
          competencia: string | null
          created_at: string | null
          data: string
          faturamento_atual: number | null
          id: string
          meta_faturamento: number
          meta_pedidos: number
          meta_pedidos_direto: number | null
          pedidos_atual: number | null
          pedidos_direto_atual: number | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          competencia?: string | null
          created_at?: string | null
          data: string
          faturamento_atual?: number | null
          id?: string
          meta_faturamento: number
          meta_pedidos: number
          meta_pedidos_direto?: number | null
          pedidos_atual?: number | null
          pedidos_direto_atual?: number | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          competencia?: string | null
          created_at?: string | null
          data?: string
          faturamento_atual?: number | null
          id?: string
          meta_faturamento?: number
          meta_pedidos?: number
          meta_pedidos_direto?: number | null
          pedidos_atual?: number | null
          pedidos_direto_atual?: number | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      movimentacoes_estoque: {
        Row: {
          competencia: string | null
          created_at: string | null
          custo_unit_momento: number | null
          id: string
          insumo_id: string
          observacao: string | null
          quantidade: number
          referencia_id: string | null
          referencia_tipo: string | null
          saldo_apos: number
          tipo: string
          valor_total: number | null
        }
        ComputedFields: never
        Insert: {
          competencia?: string | null
          created_at?: string | null
          custo_unit_momento?: number | null
          id?: string
          insumo_id: string
          observacao?: string | null
          quantidade: number
          referencia_id?: string | null
          referencia_tipo?: string | null
          saldo_apos: number
          tipo: string
          valor_total?: number | null
        }
        Update: {
          competencia?: string | null
          created_at?: string | null
          custo_unit_momento?: number | null
          id?: string
          insumo_id?: string
          observacao?: string | null
          quantidade?: number
          referencia_id?: string | null
          referencia_tipo?: string | null
          saldo_apos?: number
          tipo?: string
          valor_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "movimentacoes_estoque_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentacoes_estoque_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentacoes_estoque_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentacoes_estoque_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentacoes_estoque_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
        ]
      }
      nf_entrada: {
        Row: {
          carta_correcao: string | null
          chave_acesso: string | null
          chave_gerada: boolean | null
          committed_at: string | null
          competencia: string | null
          confianca_extracao: number | null
          created_at: string
          data_cancelamento: string | null
          data_carta_correcao: string | null
          data_emissao: string | null
          dfe_versao: number | null
          fornecedor_id: string | null
          id: string
          justificativa_cancelamento: string | null
          manifestacao_destinatario: string | null
          nfe_completa: boolean | null
          nota_fiscal_id: string | null
          numero_carta_correcao: string | null
          numero_nf: string | null
          origem: string | null
          situacao_sefaz: string | null
          status: string
          valor_total: number | null
          xml_raw: string | null
        }
        ComputedFields: never
        Insert: {
          carta_correcao?: string | null
          chave_acesso?: string | null
          chave_gerada?: boolean | null
          committed_at?: string | null
          competencia?: string | null
          confianca_extracao?: number | null
          created_at?: string
          data_cancelamento?: string | null
          data_carta_correcao?: string | null
          data_emissao?: string | null
          dfe_versao?: number | null
          fornecedor_id?: string | null
          id?: string
          justificativa_cancelamento?: string | null
          manifestacao_destinatario?: string | null
          nfe_completa?: boolean | null
          nota_fiscal_id?: string | null
          numero_carta_correcao?: string | null
          numero_nf?: string | null
          origem?: string | null
          situacao_sefaz?: string | null
          status?: string
          valor_total?: number | null
          xml_raw?: string | null
        }
        Update: {
          carta_correcao?: string | null
          chave_acesso?: string | null
          chave_gerada?: boolean | null
          committed_at?: string | null
          competencia?: string | null
          confianca_extracao?: number | null
          created_at?: string
          data_cancelamento?: string | null
          data_carta_correcao?: string | null
          data_emissao?: string | null
          dfe_versao?: number | null
          fornecedor_id?: string | null
          id?: string
          justificativa_cancelamento?: string | null
          manifestacao_destinatario?: string | null
          nfe_completa?: boolean | null
          nota_fiscal_id?: string | null
          numero_carta_correcao?: string | null
          numero_nf?: string | null
          origem?: string | null
          situacao_sefaz?: string | null
          status?: string
          valor_total?: number | null
          xml_raw?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nf_entrada_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_nota_fiscal_id_fkey"
            columns: ["nota_fiscal_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_nota_fiscal_id_fkey"
            columns: ["nota_fiscal_id"]
            isOneToOne: false
            referencedRelation: "v_notas_fiscais_atual"
            referencedColumns: ["id"]
          },
        ]
      }
      nf_entrada_item: {
        Row: {
          created_at: string
          depara_id: string | null
          descricao_xml: string | null
          ean: string | null
          fator: number | null
          id: string
          insumo_id: string | null
          ncm: string | null
          nf_entrada_id: string
          num_item: number | null
          qtd_convertida: number | null
          quantidade: number | null
          status_match: string
          unidade_xml: string | null
          valor_total: number | null
          valor_unitario: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          depara_id?: string | null
          descricao_xml?: string | null
          ean?: string | null
          fator?: number | null
          id?: string
          insumo_id?: string | null
          ncm?: string | null
          nf_entrada_id: string
          num_item?: number | null
          qtd_convertida?: number | null
          quantidade?: number | null
          status_match?: string
          unidade_xml?: string | null
          valor_total?: number | null
          valor_unitario?: number | null
        }
        Update: {
          created_at?: string
          depara_id?: string | null
          descricao_xml?: string | null
          ean?: string | null
          fator?: number | null
          id?: string
          insumo_id?: string | null
          ncm?: string | null
          nf_entrada_id?: string
          num_item?: number | null
          qtd_convertida?: number | null
          quantidade?: number | null
          status_match?: string
          unidade_xml?: string | null
          valor_total?: number | null
          valor_unitario?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "nf_entrada_item_depara_id_fkey"
            columns: ["depara_id"]
            isOneToOne: false
            referencedRelation: "depara_nf_insumo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_item_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_item_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_item_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_item_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_item_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_item_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "nf_entrada"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_item_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_entrada_atual"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_item_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_pendentes"
            referencedColumns: ["id"]
          },
        ]
      }
      nfe_webhook_eventos: {
        Row: {
          caminho_danfe: string | null
          caminho_xml_nota_fiscal: string | null
          chave_nfe: string | null
          cnpj_emitente: string
          erro: string | null
          id: string
          mensagem_sefaz: string | null
          numero: string | null
          payload: Json | null
          processado: boolean
          protocolo: string | null
          recebido_em: string
          ref: string
          serie: string | null
          status: string
          status_sefaz: string | null
        }
        ComputedFields: never
        Insert: {
          caminho_danfe?: string | null
          caminho_xml_nota_fiscal?: string | null
          chave_nfe?: string | null
          cnpj_emitente: string
          erro?: string | null
          id?: string
          mensagem_sefaz?: string | null
          numero?: string | null
          payload?: Json | null
          processado?: boolean
          protocolo?: string | null
          recebido_em?: string
          ref: string
          serie?: string | null
          status: string
          status_sefaz?: string | null
        }
        Update: {
          caminho_danfe?: string | null
          caminho_xml_nota_fiscal?: string | null
          chave_nfe?: string | null
          cnpj_emitente?: string
          erro?: string | null
          id?: string
          mensagem_sefaz?: string | null
          numero?: string | null
          payload?: Json | null
          processado?: boolean
          protocolo?: string | null
          recebido_em?: string
          ref?: string
          serie?: string | null
          status?: string
          status_sefaz?: string | null
        }
        Relationships: []
      }
      notas_fiscais: {
        Row: {
          chave_acesso: string | null
          competencia: string | null
          created_at: string | null
          data_emissao: string
          fornecedor_id: string | null
          id: string
          numero_nf: string | null
          observacoes: string | null
          origem: string | null
          status: string | null
          valor_total: number
          xml_raw: string | null
        }
        ComputedFields: never
        Insert: {
          chave_acesso?: string | null
          competencia?: string | null
          created_at?: string | null
          data_emissao: string
          fornecedor_id?: string | null
          id?: string
          numero_nf?: string | null
          observacoes?: string | null
          origem?: string | null
          status?: string | null
          valor_total: number
          xml_raw?: string | null
        }
        Update: {
          chave_acesso?: string | null
          competencia?: string | null
          created_at?: string | null
          data_emissao?: string
          fornecedor_id?: string | null
          id?: string
          numero_nf?: string | null
          observacoes?: string | null
          origem?: string | null
          status?: string | null
          valor_total?: number
          xml_raw?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notas_fiscais_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      operacao_checklist_itens: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          ordem: number
          texto: string
          turno: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          ordem?: number
          texto: string
          turno: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          ordem?: number
          texto?: string
          turno?: string
        }
        Relationships: []
      }
      operacao_checklist_registros: {
        Row: {
          data: string
          feito_em: string
          feito_por: string | null
          feito_por_usuario: string | null
          id: string
          item_id: string
        }
        ComputedFields: never
        Insert: {
          data: string
          feito_em?: string
          feito_por?: string | null
          feito_por_usuario?: string | null
          id?: string
          item_id: string
        }
        Update: {
          data?: string
          feito_em?: string
          feito_por?: string | null
          feito_por_usuario?: string | null
          id?: string
          item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "operacao_checklist_registros_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "operacao_checklist_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      operacao_etiqueta_presets: {
        Row: {
          ativo: boolean
          conservacao: string
          created_at: string
          id: string
          nome: string
          observacao: string | null
          ordem: number
          temperatura: string | null
          updated_at: string
          validade_horas: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          conservacao?: string
          created_at?: string
          id?: string
          nome: string
          observacao?: string | null
          ordem?: number
          temperatura?: string | null
          updated_at?: string
          validade_horas: number
        }
        Update: {
          ativo?: boolean
          conservacao?: string
          created_at?: string
          id?: string
          nome?: string
          observacao?: string | null
          ordem?: number
          temperatura?: string | null
          updated_at?: string
          validade_horas?: number
        }
        Relationships: []
      }
      order_costs: {
        Row: {
          aplica_em: string
          categoria: string | null
          custo_pedido_id: string | null
          custo_total: number | null
          custo_unitario: number
          descricao: string
          estimado: boolean
          id: string
          origem: string
          pedido_id: string
          quantidade: number
          registrado_em: string
        }
        ComputedFields: never
        Insert: {
          aplica_em: string
          categoria?: string | null
          custo_pedido_id?: string | null
          custo_total?: never
          custo_unitario: number
          descricao: string
          estimado?: boolean
          id?: string
          origem?: string
          pedido_id: string
          quantidade?: number
          registrado_em?: string
        }
        Update: {
          aplica_em?: string
          categoria?: string | null
          custo_pedido_id?: string | null
          custo_total?: never
          custo_unitario?: number
          descricao?: string
          estimado?: boolean
          id?: string
          origem?: string
          pedido_id?: string
          quantidade?: number
          registrado_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_costs_custo_pedido_id_fkey"
            columns: ["custo_pedido_id"]
            isOneToOne: false
            referencedRelation: "custos_pedido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_costs_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_costs_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      pagamentos_equipe: {
        Row: {
          colaborador_id: string
          conta_a_pagar_id: string | null
          created_at: string
          data_pagamento: string | null
          data_prevista: string
          extrato_id: string | null
          id: string
          observacao: string | null
          periodo_fim: string
          periodo_ini: string
          status: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          colaborador_id: string
          conta_a_pagar_id?: string | null
          created_at?: string
          data_pagamento?: string | null
          data_prevista: string
          extrato_id?: string | null
          id?: string
          observacao?: string | null
          periodo_fim: string
          periodo_ini: string
          status?: string
          valor: number
        }
        Update: {
          colaborador_id?: string
          conta_a_pagar_id?: string | null
          created_at?: string
          data_pagamento?: string | null
          data_prevista?: string
          extrato_id?: string | null
          id?: string
          observacao?: string | null
          periodo_fim?: string
          periodo_ini?: string
          status?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "pagamentos_equipe_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamentos_equipe_conta_a_pagar_id_fkey"
            columns: ["conta_a_pagar_id"]
            isOneToOne: false
            referencedRelation: "contas_a_pagar"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamentos_equipe_conta_a_pagar_id_fkey"
            columns: ["conta_a_pagar_id"]
            isOneToOne: false
            referencedRelation: "v_contas_a_pagar_atual"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamentos_equipe_extrato_id_fkey"
            columns: ["extrato_id"]
            isOneToOne: false
            referencedRelation: "extrato_bancario"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos: {
        Row: {
          canal: string | null
          cliente_id: string | null
          cmv_status: string | null
          competencia: string | null
          created_at: string | null
          data_pedido: string | null
          desconto: number | null
          id: string
          numero_pedido: string | null
          observacoes: string | null
          status: string | null
          subtotal: number
          taxa_entrega: number | null
          taxa_plataforma: number | null
          tipo_entrega: string | null
          total: number
        }
        ComputedFields: never
        Insert: {
          canal?: string | null
          cliente_id?: string | null
          cmv_status?: string | null
          competencia?: string | null
          created_at?: string | null
          data_pedido?: string | null
          desconto?: number | null
          id?: string
          numero_pedido?: string | null
          observacoes?: string | null
          status?: string | null
          subtotal: number
          taxa_entrega?: number | null
          taxa_plataforma?: number | null
          tipo_entrega?: string | null
          total: number
        }
        Update: {
          canal?: string | null
          cliente_id?: string | null
          cmv_status?: string | null
          competencia?: string | null
          created_at?: string | null
          data_pedido?: string | null
          desconto?: number | null
          id?: string
          numero_pedido?: string | null
          observacoes?: string | null
          status?: string | null
          subtotal?: number
          taxa_entrega?: number | null
          taxa_plataforma?: number | null
          tipo_entrega?: string | null
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos_compra: {
        Row: {
          created_at: string
          criado_por: string | null
          data_pedido: string
          enviado_em: string | null
          fornecedor_id: string | null
          id: string
          nf_entrada_id: string | null
          observacoes: string | null
          previsao_entrega: string | null
          status: string
          texto_enviado: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criado_por?: string | null
          data_pedido?: string
          enviado_em?: string | null
          fornecedor_id?: string | null
          id?: string
          nf_entrada_id?: string | null
          observacoes?: string | null
          previsao_entrega?: string | null
          status?: string
          texto_enviado?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          data_pedido?: string
          enviado_em?: string | null
          fornecedor_id?: string | null
          id?: string
          nf_entrada_id?: string | null
          observacoes?: string | null
          previsao_entrega?: string | null
          status?: string
          texto_enviado?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_compra_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "nf_entrada"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_entrada_atual"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_pendentes"
            referencedColumns: ["id"]
          },
        ]
      }
      periodos_mensais: {
        Row: {
          aberto_em: string | null
          cmv: number | null
          competencia: string
          despesas: number | null
          entradas_caixa: number | null
          faturamento: number | null
          fechado_em: string | null
          observacoes: string | null
          resultado: number | null
          saidas_caixa: number | null
          saldo_caixa: number | null
          status: string
          total_pedidos: number | null
        }
        ComputedFields: never
        Insert: {
          aberto_em?: string | null
          cmv?: number | null
          competencia: string
          despesas?: number | null
          entradas_caixa?: number | null
          faturamento?: number | null
          fechado_em?: string | null
          observacoes?: string | null
          resultado?: number | null
          saidas_caixa?: number | null
          saldo_caixa?: number | null
          status?: string
          total_pedidos?: number | null
        }
        Update: {
          aberto_em?: string | null
          cmv?: number | null
          competencia?: string
          despesas?: number | null
          entradas_caixa?: number | null
          faturamento?: number | null
          fechado_em?: string | null
          observacoes?: string | null
          resultado?: number | null
          saidas_caixa?: number | null
          saldo_caixa?: number | null
          status?: string
          total_pedidos?: number | null
        }
        Relationships: []
      }
      plano_alavancas: {
        Row: {
          ativo: boolean
          atualizado_em: string
          como_fazer: string | null
          depende_volume: boolean
          id: string
          nome: string
          ordem: number
          valor: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          como_fazer?: string | null
          depende_volume?: boolean
          id?: string
          nome: string
          ordem?: number
          valor?: number
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          como_fazer?: string | null
          depende_volume?: boolean
          id?: string
          nome?: string
          ordem?: number
          valor?: number
        }
        Relationships: []
      }
      plano_custos_fixos: {
        Row: {
          ativo: boolean
          atualizado_em: string
          colaborador_id: string | null
          dia_vencimento: number
          forma_pagamento: string | null
          id: string
          motivo: string | null
          nome: string
          prioridade: number
          risco_atraso: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          colaborador_id?: string | null
          dia_vencimento?: number
          forma_pagamento?: string | null
          id?: string
          motivo?: string | null
          nome: string
          prioridade?: number
          risco_atraso?: string | null
          valor?: number
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          colaborador_id?: string | null
          dia_vencimento?: number
          forma_pagamento?: string | null
          id?: string
          motivo?: string | null
          nome?: string
          prioridade?: number
          risco_atraso?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "plano_custos_fixos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      plano_premissas: {
        Row: {
          atualizado_em: string
          chave: string
          formato: string
          observacao: string | null
          ordem: number
          rotulo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          chave: string
          formato?: string
          observacao?: string | null
          ordem?: number
          rotulo: string
          valor: number
        }
        Update: {
          atualizado_em?: string
          chave?: string
          formato?: string
          observacao?: string | null
          ordem?: number
          rotulo?: string
          valor?: number
        }
        Relationships: []
      }
      produtos: {
        Row: {
          acao_preco: string | null
          ativo: boolean | null
          categoria_id: string | null
          codigo_externo: string | null
          created_at: string | null
          descricao: string | null
          foto_url: string | null
          id: string
          nome: string
          preco_direto: number | null
          preco_ifood: number | null
          preco_venda: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          acao_preco?: string | null
          ativo?: boolean | null
          categoria_id?: string | null
          codigo_externo?: string | null
          created_at?: string | null
          descricao?: string | null
          foto_url?: string | null
          id?: string
          nome: string
          preco_direto?: number | null
          preco_ifood?: number | null
          preco_venda: number
          updated_at?: string | null
        }
        Update: {
          acao_preco?: string | null
          ativo?: boolean | null
          categoria_id?: string | null
          codigo_externo?: string | null
          created_at?: string | null
          descricao?: string | null
          foto_url?: string | null
          id?: string
          nome?: string
          preco_direto?: number | null
          preco_ifood?: number | null
          preco_venda?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "produtos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias_produto"
            referencedColumns: ["id"]
          },
        ]
      }
      recebimentos_compra: {
        Row: {
          id: string
          nf_entrada_id: string | null
          observacoes: string | null
          pedido_id: string | null
          recebido_em: string
          recebido_por: string
          recebido_por_usuario: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          nf_entrada_id?: string | null
          observacoes?: string | null
          pedido_id?: string | null
          recebido_em?: string
          recebido_por: string
          recebido_por_usuario?: string | null
          status: string
        }
        Update: {
          id?: string
          nf_entrada_id?: string | null
          observacoes?: string | null
          pedido_id?: string | null
          recebido_em?: string
          recebido_por?: string
          recebido_por_usuario?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "recebimentos_compra_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "nf_entrada"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_entrada_atual"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_pendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_compra"
            referencedColumns: ["id"]
          },
        ]
      }
      recebimentos_compra_itens: {
        Row: {
          conservacao: string
          descricao: string
          divergencia: string | null
          embalagem_ok: boolean
          id: string
          insumo_id: string | null
          item_pedido_id: string | null
          nf_item_id: string | null
          quantidade_esperada: number | null
          quantidade_recebida: number | null
          recebimento_id: string
          temperatura: number | null
          unidade: string | null
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          conservacao?: string
          descricao: string
          divergencia?: string | null
          embalagem_ok?: boolean
          id?: string
          insumo_id?: string | null
          item_pedido_id?: string | null
          nf_item_id?: string | null
          quantidade_esperada?: number | null
          quantidade_recebida?: number | null
          recebimento_id: string
          temperatura?: number | null
          unidade?: string | null
          validade?: string | null
        }
        Update: {
          conservacao?: string
          descricao?: string
          divergencia?: string | null
          embalagem_ok?: boolean
          id?: string
          insumo_id?: string | null
          item_pedido_id?: string | null
          nf_item_id?: string | null
          quantidade_esperada?: number | null
          quantidade_recebida?: number | null
          recebimento_id?: string
          temperatura?: number | null
          unidade?: string | null
          validade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recebimentos_compra_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_itens_item_pedido_id_fkey"
            columns: ["item_pedido_id"]
            isOneToOne: false
            referencedRelation: "itens_pedido_compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_itens_nf_item_id_fkey"
            columns: ["nf_item_id"]
            isOneToOne: false
            referencedRelation: "nf_entrada_item"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_compra_itens_recebimento_id_fkey"
            columns: ["recebimento_id"]
            isOneToOne: false
            referencedRelation: "recebimentos_compra"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_version_items: {
        Row: {
          custo_unitario_snapshot: number | null
          id: string
          insumo_id: string | null
          item_type: string
          ordem: number
          percentual_perda: number
          produto_componente_id: string | null
          quantidade: number
          recipe_version_id: string
          unidade_uso: string | null
        }
        ComputedFields: never
        Insert: {
          custo_unitario_snapshot?: number | null
          id?: string
          insumo_id?: string | null
          item_type: string
          ordem?: number
          percentual_perda?: number
          produto_componente_id?: string | null
          quantidade: number
          recipe_version_id: string
          unidade_uso?: string | null
        }
        Update: {
          custo_unitario_snapshot?: number | null
          id?: string
          insumo_id?: string | null
          item_type?: string
          ordem?: number
          percentual_perda?: number
          produto_componente_id?: string | null
          quantidade?: number
          recipe_version_id?: string
          unidade_uso?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recipe_version_items_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_version_items_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_version_items_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_version_items_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_version_items_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_version_items_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_version_items_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_composto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_version_items_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_version_items_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_fichas_desatualizadas"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_version_items_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_margem_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_version_items_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_pendencias_custo"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_version_items_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "v_plano_cardapio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_version_items_produto_componente_id_fkey"
            columns: ["produto_componente_id"]
            isOneToOne: false
            referencedRelation: "vw_cmv_produtos"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_version_items_recipe_version_id_fkey"
            columns: ["recipe_version_id"]
            isOneToOne: false
            referencedRelation: "recipe_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_versions: {
        Row: {
          cmv_snapshot: number | null
          cobertura_pct: number | null
          criado_em: string
          criado_por: string
          custo_confiavel: boolean
          id: string
          motivo: string | null
          numero_versao: number
          produto_id: string
          publicado_em: string | null
          rendimento: number
          status: string
          unidade_rendimento: string
          vigente_ate: string | null
          vigente_desde: string | null
        }
        ComputedFields: never
        Insert: {
          cmv_snapshot?: number | null
          cobertura_pct?: number | null
          criado_em?: string
          criado_por?: string
          custo_confiavel?: boolean
          id?: string
          motivo?: string | null
          numero_versao: number
          produto_id: string
          publicado_em?: string | null
          rendimento?: number
          status?: string
          unidade_rendimento?: string
          vigente_ate?: string | null
          vigente_desde?: string | null
        }
        Update: {
          cmv_snapshot?: number | null
          cobertura_pct?: number | null
          criado_em?: string
          criado_por?: string
          custo_confiavel?: boolean
          id?: string
          motivo?: string | null
          numero_versao?: number
          produto_id?: string
          publicado_em?: string | null
          rendimento?: number
          status?: string
          unidade_rendimento?: string
          vigente_ate?: string | null
          vigente_desde?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recipe_versions_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_versions_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_composto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_versions_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_versions_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_fichas_desatualizadas"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_versions_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_margem_produto"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_versions_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_pendencias_custo"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "recipe_versions_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_plano_cardapio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_versions_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "vw_cmv_produtos"
            referencedColumns: ["produto_id"]
          },
        ]
      }
      registros_producao: {
        Row: {
          competencia: string | null
          created_at: string | null
          data: string
          funcionarios_presentes: number | null
          hora_fim: string | null
          hora_inicio: string | null
          id: string
          observacoes: string | null
          pedidos_realizados: number | null
          tempo_medio_preparo_min: number | null
          turno: string | null
        }
        ComputedFields: never
        Insert: {
          competencia?: string | null
          created_at?: string | null
          data: string
          funcionarios_presentes?: number | null
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          observacoes?: string | null
          pedidos_realizados?: number | null
          tempo_medio_preparo_min?: number | null
          turno?: string | null
        }
        Update: {
          competencia?: string | null
          created_at?: string | null
          data?: string
          funcionarios_presentes?: number | null
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          observacoes?: string | null
          pedidos_realizados?: number | null
          tempo_medio_preparo_min?: number | null
          turno?: string | null
        }
        Relationships: []
      }
      regras_extrato: {
        Row: {
          categoria: string | null
          criado_em: string
          grupo: string
          id: string
          padrao: string
          sentido: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          criado_em?: string
          grupo: string
          id?: string
          padrao: string
          sentido?: string
        }
        Update: {
          categoria?: string | null
          criado_em?: string
          grupo?: string
          id?: string
          padrao?: string
          sentido?: string
        }
        Relationships: []
      }
      suporte_conversas: {
        Row: {
          created_at: string
          id: string
          titulo: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          titulo?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          titulo?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      suporte_mensagens: {
        Row: {
          conteudo: string
          conversa_id: string
          created_at: string
          ferramentas: string[]
          id: string
          modelo: string | null
          papel: string
          tokens_entrada: number | null
          tokens_saida: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conteudo: string
          conversa_id: string
          created_at?: string
          ferramentas?: string[]
          id?: string
          modelo?: string | null
          papel: string
          tokens_entrada?: number | null
          tokens_saida?: number | null
          user_id: string
        }
        Update: {
          conteudo?: string
          conversa_id?: string
          created_at?: string
          ferramentas?: string[]
          id?: string
          modelo?: string | null
          papel?: string
          tokens_entrada?: number | null
          tokens_saida?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suporte_mensagens_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "suporte_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_producoes: {
        Row: {
          creditado_uso: number | null
          criada_em: string | null
          custo_total: number | null
          custo_unit_uso: number | null
          id: string | null
          insumo_produzido_id: string | null
          insumo_produzido_nome: string | null
          itens: number | null
          itens_sem_custo: number | null
          lotes: number | null
          observacao: string | null
          perda_pct: number | null
          perda_uso: number | null
          rendimento_esperado_uso: number | null
          rendimento_real_uso: number | null
          responsavel: string | null
          subreceita_id: string | null
          subreceita_nome: string | null
          unidade_produzido: string | null
        }
        Relationships: []
      }
      v_ifood_mensal: {
        Row: {
          competencia: string | null
          importacao_id: string | null
          arquivo_nome: string | null
          importado_em: string | null
          cobertura_inicio: string | null
          cobertura_fim: string | null
          linhas: number | null
          pedidos: number | null
          vendas: number | null
          comissao: number | null
          base_comissao: number | null
          taxa_transacao: number | null
          outras_cobrancas: number | null
          taxas_comissoes: number | null
          taxa_servico_cliente: number | null
          outras_retencoes: number | null
          promo_loja_item: number | null
          promo_loja_entrega: number | null
          promo_loja_carrinho: number | null
          promo_loja_outras: number | null
          promo_loja: number | null
          promo_ifood_item: number | null
          promo_ifood_entrega: number | null
          promo_ifood_carrinho: number | null
          promo_ifood_outras: number | null
          promo_ifood: number | null
          reembolsos: number | null
          outros: number | null
          ajustes: number | null
          total_faturamento: number | null
          recebido_direto_loja: number | null
          pago_pelo_ifood: number | null
          repasses: Json | null
        }
        Relationships: []
      }
      bi_kpis_mensais: {
        Row: {
          cmv_pct: number | null
          cmv_total: number | null
          dias_com_venda: number | null
          faturamento_total: number | null
          lucro_bruto: number | null
          margem_bruta_pct: number | null
          mes: string | null
          resultado_liquido: number | null
          ticket_medio_dia: number | null
          total_despesas: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_alerta_precos: {
        Row: {
          data_registro: string | null
          insumo_id: string | null
          insumo_nome: string | null
          media_anterior: number | null
          preco_atual: number | null
          semaforo: string | null
          variacao_pct: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_precos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
        ]
      }
      v_bi_caixa_atual: {
        Row: {
          categoria: string | null
          competencia: string | null
          conta: string | null
          created_at: string | null
          data: string | null
          descricao: string | null
          id: string | null
          origem: string | null
          tipo: string | null
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          competencia?: string | null
          conta?: string | null
          created_at?: string | null
          data?: string | null
          descricao?: string | null
          id?: string | null
          origem?: string | null
          tipo?: string | null
          valor?: number | null
        }
        Update: {
          categoria?: string | null
          competencia?: string | null
          conta?: string | null
          created_at?: string | null
          data?: string | null
          descricao?: string | null
          id?: string | null
          origem?: string | null
          tipo?: string | null
          valor?: number | null
        }
        Relationships: []
      }
      v_bi_vendas_atual: {
        Row: {
          competencia: string | null
          created_at: string | null
          custo_insumos: number | null
          data: string | null
          descricao: string | null
          despesas: number | null
          diarias: number | null
          faturamento: number | null
          id: string | null
          origem: string | null
          outros: number | null
          taxas: number | null
          tipo: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          competencia?: string | null
          created_at?: string | null
          custo_insumos?: number | null
          data?: string | null
          descricao?: string | null
          despesas?: number | null
          diarias?: number | null
          faturamento?: number | null
          id?: string | null
          origem?: string | null
          outros?: number | null
          taxas?: number | null
          tipo?: string | null
          updated_at?: string | null
        }
        Update: {
          competencia?: string | null
          created_at?: string | null
          custo_insumos?: number | null
          data?: string | null
          descricao?: string | null
          despesas?: number | null
          diarias?: number | null
          faturamento?: number | null
          id?: string | null
          origem?: string | null
          outros?: number | null
          taxas?: number | null
          tipo?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      v_caixa_dinheiro: {
        Row: {
          data: string | null
          status: string | null
          saldo: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_caixa_livre: {
        Row: {
          caixa: number | null
          data: string | null
          faturamento_bruto: number | null
          lucro_bruto: number | null
          semaforo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_cmv_composto: {
        Row: {
          cmv: number | null
          cmv_pct: number | null
          cobertura_pct: number | null
          custo_confiavel: boolean | null
          itens: number | null
          itens_sem_custo: number | null
          nome: string | null
          preco_venda: number | null
          produto_id: string | null
          status_custo: string | null
          tem_ciclo: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_cmv_pedido: {
        Row: {
          canal: string | null
          cmv_congelado: boolean | null
          cmv_produtos: number | null
          cmv_total: number | null
          custo_confiavel: boolean | null
          custos_pedido: number | null
          data_pedido: string | null
          numero_pedido: string | null
          origem_cmv: string | null
          pedido_id: string | null
          tipo_entrega: string | null
          total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_cmv_produto: {
        Row: {
          cmv: number | null
          cmv_pct: number | null
          cobertura_pct: number | null
          custo_confiavel: boolean | null
          margem: number | null
          nome: string | null
          preco_venda: number | null
          produto_id: string | null
          semaforo: string | null
          tem_ciclo: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_competencias: {
        Row: {
          competencia: string | null
          eh_atual: boolean | null
          rotulo: string | null
          status: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_contas_a_pagar_atual: {
        Row: {
          categoria: string | null
          competencia: string | null
          conta_bancaria_id: string | null
          created_at: string | null
          data_emissao: string | null
          data_pagamento: string | null
          data_vencimento: string | null
          descricao: string | null
          forma_pagamento: string | null
          fornecedor_id: string | null
          id: string | null
          nf_entrada_id: string | null
          observacoes: string | null
          status: string | null
          updated_at: string | null
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          competencia?: string | null
          conta_bancaria_id?: string | null
          created_at?: string | null
          data_emissao?: string | null
          data_pagamento?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          forma_pagamento?: string | null
          fornecedor_id?: string | null
          id?: string | null
          nf_entrada_id?: string | null
          observacoes?: string | null
          status?: string | null
          updated_at?: string | null
          valor?: number | null
        }
        Update: {
          categoria?: string | null
          competencia?: string | null
          conta_bancaria_id?: string | null
          created_at?: string | null
          data_emissao?: string | null
          data_pagamento?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          forma_pagamento?: string | null
          fornecedor_id?: string | null
          id?: string | null
          nf_entrada_id?: string | null
          observacoes?: string | null
          status?: string | null
          updated_at?: string | null
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "contas_a_pagar_conta_bancaria_id_fkey"
            columns: ["conta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "nf_entrada"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_entrada_atual"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_pagar_nf_entrada_id_fkey"
            columns: ["nf_entrada_id"]
            isOneToOne: false
            referencedRelation: "v_nf_pendentes"
            referencedColumns: ["id"]
          },
        ]
      }
      v_contas_a_receber_atual: {
        Row: {
          categoria: string | null
          cliente: string | null
          competencia: string | null
          conta_bancaria_id: string | null
          created_at: string | null
          data_emissao: string | null
          data_recebimento: string | null
          data_vencimento: string | null
          descricao: string | null
          forma_recebimento: string | null
          id: string | null
          observacoes: string | null
          pedido_id: string | null
          status: string | null
          updated_at: string | null
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          cliente?: string | null
          competencia?: string | null
          conta_bancaria_id?: string | null
          created_at?: string | null
          data_emissao?: string | null
          data_recebimento?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          forma_recebimento?: string | null
          id?: string | null
          observacoes?: string | null
          pedido_id?: string | null
          status?: string | null
          updated_at?: string | null
          valor?: number | null
        }
        Update: {
          categoria?: string | null
          cliente?: string | null
          competencia?: string | null
          conta_bancaria_id?: string | null
          created_at?: string | null
          data_emissao?: string | null
          data_recebimento?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          forma_recebimento?: string | null
          id?: string | null
          observacoes?: string | null
          pedido_id?: string | null
          status?: string | null
          updated_at?: string | null
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "contas_a_receber_conta_bancaria_id_fkey"
            columns: ["conta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_receber_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_a_receber_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_cmv_pedido"
            referencedColumns: ["pedido_id"]
          },
        ]
      }
      v_dre_periodo: {
        Row: {
          cmv_pct: number | null
          cmv_total: number | null
          custos_fixos: number | null
          dias_operados: number | null
          margem_liquida_pct: number | null
          mes: string | null
          pedidos: number | null
          receita_bruta: number | null
          receita_liquida: number | null
          resultado: number | null
          taxas: number | null
          ticket_medio: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_eficiencia: {
        Row: {
          data: string | null
          funcionarios_presentes: number | null
          pedidos_por_func: number | null
          pedidos_realizados: number | null
          semaforo_preparo: string | null
          tempo_medio_preparo_min: number | null
          turno: string | null
        }
        ComputedFields: never
        Insert: {
          data?: string | null
          funcionarios_presentes?: number | null
          pedidos_por_func?: never
          pedidos_realizados?: number | null
          semaforo_preparo?: never
          tempo_medio_preparo_min?: number | null
          turno?: string | null
        }
        Update: {
          data?: string | null
          funcionarios_presentes?: number | null
          pedidos_por_func?: never
          pedidos_realizados?: number | null
          semaforo_preparo?: never
          tempo_medio_preparo_min?: number | null
          turno?: string | null
        }
        Relationships: []
      }
      v_estoque_alerta: {
        Row: {
          consumo_diario: number | null
          dias_ate_ruptura: number | null
          estoque_atual: number | null
          estoque_minimo: number | null
          id: string | null
          nome: string | null
          semaforo: string | null
          unidade_compra: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_ficha_expandida: {
        Row: {
          insumo_id: string | null
          nivel: number | null
          produto_id: string | null
          quantidade: number | null
          tem_ciclo: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_fichas_desatualizadas: {
        Row: {
          divergente: boolean | null
          nome: string | null
          nunca_publicada: boolean | null
          produto_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_insumos_sem_custo: {
        Row: {
          categoria: string | null
          custo_unitario: number | null
          estoque_atual: number | null
          id: string | null
          nome: string | null
          unidade_uso: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_insumos_sem_ean: {
        Row: {
          eans: number | null
          estoque_atual: number | null
          id: string | null
          internos: number | null
          nome: string | null
          unidade_compra: string | null
        }
        ComputedFields: never
        Insert: {
          eans?: never
          estoque_atual?: number | null
          id?: string | null
          internos?: never
          nome?: string | null
          unidade_compra?: string | null
        }
        Update: {
          eans?: never
          estoque_atual?: number | null
          id?: string | null
          internos?: never
          nome?: string | null
          unidade_compra?: string | null
        }
        Relationships: []
      }
      v_inventario_aberto: {
        Row: {
          aberta_em: string | null
          diferenca: number | null
          estoque_teorico: number | null
          exige_recontagem: boolean | null
          insumo: string | null
          insumo_id: string | null
          itens_contados: number | null
          qtd_contada: number | null
          recontagem: number | null
          sessao_id: string | null
          status: string | null
          tipo: string | null
          total_itens: number | null
          unidade_compra: string | null
          valor_diferenca: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_estoque_alerta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_custo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "v_insumos_sem_ean"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_estoque_alertas"
            referencedColumns: ["id"]
          },
        ]
      }
      v_lancamentos_atual: {
        Row: {
          categoria_id: string | null
          competencia: string | null
          created_at: string | null
          data_competencia: string | null
          data_pagamento: string | null
          data_vencimento: string | null
          descricao: string | null
          fornecedor_id: string | null
          id: string | null
          observacoes: string | null
          origem: string | null
          referencia_id: string | null
          status: string | null
          tipo: string | null
          updated_at: string | null
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          categoria_id?: string | null
          competencia?: string | null
          created_at?: string | null
          data_competencia?: string | null
          data_pagamento?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          fornecedor_id?: string | null
          id?: string | null
          observacoes?: string | null
          origem?: string | null
          referencia_id?: string | null
          status?: string | null
          tipo?: string | null
          updated_at?: string | null
          valor?: number | null
        }
        Update: {
          categoria_id?: string | null
          competencia?: string | null
          created_at?: string | null
          data_competencia?: string | null
          data_pagamento?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          fornecedor_id?: string | null
          id?: string | null
          observacoes?: string | null
          origem?: string | null
          referencia_id?: string | null
          status?: string | null
          tipo?: string | null
          updated_at?: string | null
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias_financeiras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      v_margem_produto: {
        Row: {
          cmv: number | null
          cmv_pct: number | null
          mc_direto: number | null
          mc_ifood: number | null
          mc_ifood_pct: number | null
          nome: string | null
          preco_venda: number | null
          produto_id: string | null
          semaforo_margem: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_meta_hoje: {
        Row: {
          data: string | null
          faturamento_atual: number | null
          meta_faturamento: number | null
          meta_pedidos: number | null
          meta_pedidos_direto: number | null
          pct_faturamento: number | null
          pct_pedidos: number | null
          pedidos_atual: number | null
          pedidos_direto_atual: number | null
          semaforo: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          data?: string | null
          faturamento_atual?: number | null
          meta_faturamento?: number | null
          meta_pedidos?: number | null
          meta_pedidos_direto?: number | null
          pct_faturamento?: never
          pct_pedidos?: never
          pedidos_atual?: number | null
          pedidos_direto_atual?: number | null
          semaforo?: never
          status?: string | null
        }
        Update: {
          data?: string | null
          faturamento_atual?: number | null
          meta_faturamento?: number | null
          meta_pedidos?: number | null
          meta_pedidos_direto?: number | null
          pct_faturamento?: never
          pct_pedidos?: never
          pedidos_atual?: number | null
          pedidos_direto_atual?: number | null
          semaforo?: never
          status?: string | null
        }
        Relationships: []
      }
      v_nf_entrada_atual: {
        Row: {
          chave_acesso: string | null
          chave_gerada: boolean | null
          committed_at: string | null
          competencia: string | null
          confianca_extracao: number | null
          created_at: string | null
          data_emissao: string | null
          fornecedor_id: string | null
          id: string | null
          nota_fiscal_id: string | null
          numero_nf: string | null
          origem: string | null
          status: string | null
          valor_total: number | null
          xml_raw: string | null
        }
        ComputedFields: never
        Insert: {
          chave_acesso?: string | null
          chave_gerada?: boolean | null
          committed_at?: string | null
          competencia?: string | null
          confianca_extracao?: number | null
          created_at?: string | null
          data_emissao?: string | null
          fornecedor_id?: string | null
          id?: string | null
          nota_fiscal_id?: string | null
          numero_nf?: string | null
          origem?: string | null
          status?: string | null
          valor_total?: number | null
          xml_raw?: string | null
        }
        Update: {
          chave_acesso?: string | null
          chave_gerada?: boolean | null
          committed_at?: string | null
          competencia?: string | null
          confianca_extracao?: number | null
          created_at?: string | null
          data_emissao?: string | null
          fornecedor_id?: string | null
          id?: string | null
          nota_fiscal_id?: string | null
          numero_nf?: string | null
          origem?: string | null
          status?: string | null
          valor_total?: number | null
          xml_raw?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nf_entrada_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_nota_fiscal_id_fkey"
            columns: ["nota_fiscal_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nf_entrada_nota_fiscal_id_fkey"
            columns: ["nota_fiscal_id"]
            isOneToOne: false
            referencedRelation: "v_notas_fiscais_atual"
            referencedColumns: ["id"]
          },
        ]
      }
      v_nf_pendentes: {
        Row: {
          data_emissao: string | null
          fornecedor: string | null
          id: string | null
          itens_pendentes: number | null
          itens_sem_depara: string[] | null
          numero_nf: string | null
          total_itens: number | null
          valor_total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_notas_fiscais_atual: {
        Row: {
          chave_acesso: string | null
          competencia: string | null
          created_at: string | null
          data_emissao: string | null
          fornecedor_id: string | null
          id: string | null
          numero_nf: string | null
          observacoes: string | null
          origem: string | null
          status: string | null
          valor_total: number | null
          xml_raw: string | null
        }
        ComputedFields: never
        Insert: {
          chave_acesso?: string | null
          competencia?: string | null
          created_at?: string | null
          data_emissao?: string | null
          fornecedor_id?: string | null
          id?: string | null
          numero_nf?: string | null
          observacoes?: string | null
          origem?: string | null
          status?: string | null
          valor_total?: number | null
          xml_raw?: string | null
        }
        Update: {
          chave_acesso?: string | null
          competencia?: string | null
          created_at?: string | null
          data_emissao?: string | null
          fornecedor_id?: string | null
          id?: string | null
          numero_nf?: string | null
          observacoes?: string | null
          origem?: string | null
          status?: string | null
          valor_total?: number | null
          xml_raw?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notas_fiscais_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      v_pendencias_custo: {
        Row: {
          cobertura_pct: number | null
          faturamento_afetado: number | null
          insumos_faltando: string | null
          itens_sem_custo: number | null
          nome: string | null
          pedidos_30d: number | null
          preco_venda: number | null
          prioridade: number | null
          produto_id: string | null
          status_custo: string | null
          vendas_30d: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_periodo_atual: {
        Row: {
          competencia: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_plano_cardapio: {
        Row: {
          acao_preco: string | null
          cmv: number | null
          cmv_pct_direto: number | null
          cobertura_pct: number | null
          id: string | null
          nome: string | null
          preco_direto: number | null
          preco_hoje: number | null
          preco_ifood: number | null
          sobra_direto: number | null
          sobra_ifood: number | null
          status_custo: string | null
          vendas: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_plano_dre: {
        Row: {
          adicionais: number | null
          alavancas: number | null
          anuncio: number | null
          breakeven_dia: number | null
          cmv: number | null
          custo_fixo: number | null
          faturamento: number | null
          margem_contribuicao: number | null
          mc_pct: number | null
          mc_por_pedido: number | null
          pedidos: number | null
          pedidos_dia_atual: number | null
          resultado: number | null
          resultado_com_alavancas: number | null
          subsidio: number | null
          taxas: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_resumo_mensal: {
        Row: {
          cmv: number | null
          cmv_percentual: number | null
          competencia: string | null
          despesas: number | null
          faturamento: number | null
          fechado_em: string | null
          resultado: number | null
          status: string | null
          total_pedidos: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_saude_dados: {
        Row: {
          colunas_multiempresa: number | null
          confianca_dre_pct: number | null
          fichas_a_republicar: number | null
          fichas_com_ciclo: number | null
          insumos_estoque_negativo: number | null
          insumos_fator_suspeito: number | null
          insumos_sem_custo: number | null
          inventarios_abertos: number | null
          itens_nf_sem_depara: number | null
          movimentacoes_custo_zero: number | null
          notas_nao_commitadas: number | null
          pedidos_confiaveis: number | null
          pedidos_estimados: number | null
          pedidos_pendentes: number | null
          produtos_ok: number | null
          produtos_pendentes: number | null
          produtos_sem_ficha: number | null
          saude_produtos_pct: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_saude_sistema: {
        Row: {
          backup_tables_public: number | null
          categorias: number | null
          custos_fixos: number | null
          fichas_tecnicas: number | null
          fornecedores: number | null
          historico_precos: number | null
          insumos_com_custo: number | null
          insumos_sem_custo: number | null
          itens_nf_revisar: number | null
          movimentacoes: number | null
          nf_commitadas: number | null
          nf_staging_pendentes: number | null
          pedidos: number | null
          produtos: number | null
          total_insumos: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_cmv_produtos: {
        Row: {
          cmv_pct: number | null
          cobertura_pct: number | null
          custo_confiavel: boolean | null
          custo_total: number | null
          lucro: number | null
          nome: string | null
          preco_venda: number | null
          produto_id: string | null
          tem_ciclo: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_dre_mensal: {
        Row: {
          cmv: number | null
          custo_fixo: number | null
          descontos: number | null
          lucro_bruto: number | null
          margem_bruta_pct: number | null
          mes: string | null
          qtd_pedidos: number | null
          receita_bruta: number | null
          receita_liquida: number | null
          resultado_operacional: number | null
          taxa_entrega_memo: number | null
          taxa_plataforma: number | null
          total_recebido_memo: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_estoque_alertas: {
        Row: {
          categoria: string | null
          custo_unitario: number | null
          estoque_atual: number | null
          estoque_minimo: number | null
          id: string | null
          nome: string | null
          status_estoque: string | null
          unidade_compra: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_financeiro_resumo: {
        Row: {
          a_pagar_aberto: number | null
          a_pagar_vencido: number | null
          a_receber_aberto: number | null
          a_receber_vencido: number | null
          saldo_contas_ativas: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_fluxo_caixa: {
        Row: {
          categoria: string | null
          data: string | null
          data_liquidacao: string | null
          descricao: string | null
          direcao: string | null
          origem: string | null
          status: string | null
          valor: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_resumo_financeiro: {
        Row: {
          cmv_pct_dia: number | null
          custo_insumos: number | null
          data: string | null
          faturamento_bruto: number | null
          lucro_bruto: number | null
          ticket_medio: number | null
          total_pedidos: number | null
        }
        ComputedFields: never
        Insert: {
          cmv_pct_dia?: never
          custo_insumos?: number | null
          data?: string | null
          faturamento_bruto?: number | null
          lucro_bruto?: number | null
          ticket_medio?: never
          total_pedidos?: number | null
        }
        Update: {
          cmv_pct_dia?: never
          custo_insumos?: number | null
          data?: string | null
          faturamento_bruto?: number | null
          lucro_bruto?: number | null
          ticket_medio?: never
          total_pedidos?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      fn_ifood_importar: {
        Args: { p_arquivo: string; p_competencia: string; p_linhas: Json }
        Returns: Json
      }
      fn_entregas_importar_foody: {
        Args: { p_itens: Json }
        Returns: Json
      }
      app_ajuste: { Args: { p_itens: Json; p_motivo: string }; Returns: Json }
      app_buscar_codigo: { Args: { p_codigo: string }; Returns: Json }
      app_cancelar_nf: { Args: { p_nota: string }; Returns: Json }
      app_consumo: { Args: { p_dias: number }; Returns: Json }
      app_dashboard: { Args: Record<PropertyKey, never>; Returns: Json }
      app_entrada_bipe: { Args: { p_itens: Json }; Returns: Json }
      app_faturamento: {
        Args: { p_data: string; p_valor: number }
        Returns: Json
      }
      app_ficha: { Args: { p_produto: string }; Returns: Json }
      app_insumos_lista: { Args: Record<PropertyKey, never>; Returns: Json }
      app_mov: {
        Args: { p_itens: Json; p_obs: string; p_tipo: string }
        Returns: Json
      }
      app_nf_commit: { Args: { p_nf_id: string }; Returns: Json }
      app_nf_detalhe: { Args: { p_nf_id: string }; Returns: Json }
      app_nf_dismiss: {
        Args: { p_motivo?: string; p_nf_id: string }
        Returns: Json
      }
      app_nf_ignorar: { Args: { p_item_id: string }; Returns: Json }
      app_nf_lista: { Args: Record<PropertyKey, never>; Returns: Json }
      app_nf_match: {
        Args: { p_fator?: number; p_insumo_id: string; p_item_id: string }
        Returns: Json
      }
      app_notas_recentes: { Args: Record<PropertyKey, never>; Returns: Json }
      app_novo_fornecedor: {
        Args: { p_contato: string; p_nome: string }
        Returns: Json
      }
      app_novo_insumo: {
        Args: {
          p_codigo_barras?: string
          p_inicial: number
          p_minimo: number
          p_nome: string
          p_unidade: string
        }
        Returns: Json
      }
      app_novo_produto: {
        Args: { p_nome: string; p_preco: number }
        Returns: Json
      }
      app_produtos: { Args: Record<PropertyKey, never>; Returns: Json }
      app_receber_nf: {
        Args: {
          p_data: string
          p_fornecedor_id: string
          p_itens: Json
          p_numero: string
        }
        Returns: Json
      }
      app_registrar_venda: {
        Args: { p_canal: string; p_itens: Json }
        Returns: Json
      }
      app_remover_fornecedor: { Args: { p_id: string }; Returns: Json }
      app_remover_insumo: { Args: { p_id: string }; Returns: Json }
      app_remover_produto: { Args: { p_id: string }; Returns: Json }
      app_set_codigo_barras: {
        Args: { p_codigo: string; p_id: string }
        Returns: Json
      }
      app_set_ficha: {
        Args: { p_itens: Json; p_produto: string }
        Returns: Json
      }
      calcular_resumo_mes: {
        Args: { p_comp: string }
        Returns: {
          cmv: number
          despesas: number
          entradas_caixa: number
          faturamento: number
          resultado: number
          saidas_caixa: number
          saldo_caixa: number
          total_pedidos: number
        }[]
      }
      commit_nf_entrada: { Args: { p_id: string }; Returns: string }
      f_norm: { Args: { txt: string }; Returns: string }
      fechar_mes: {
        Args: { p_comp?: string }
        Returns: {
          aberto_em: string | null
          cmv: number | null
          competencia: string
          despesas: number | null
          entradas_caixa: number | null
          faturamento: number | null
          fechado_em: string | null
          observacoes: string | null
          resultado: number | null
          saidas_caixa: number | null
          saldo_caixa: number | null
          status: string
          total_pedidos: number | null
        }
        SetofOptions: {
          from: "*"
          to: "periodos_mensais"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fn_abrir_inventario: {
        Args: { p_desc?: string; p_filtro?: string; p_tipo: string }
        Returns: string
      }
      fn_atualizar_custos_lote: {
        Args: { p_itens: Json }
        Returns: {
          custo_anterior: number
          custo_novo: number
          insumo_id: string
          nome: string
        }[]
      }
      fn_auditar: {
        Args: {
          p_acao: string
          p_alvo?: string
          p_alvo_id?: string
          p_ator?: string
          p_detalhe?: Json
          p_ip?: string
          p_origem?: string
        }
        Returns: undefined
      }
      fn_baixar_contas_pelo_extrato: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fn_buscar_por_codigo: {
        Args: { p_codigo: string }
        Returns: {
          custo_unitario: number
          descricao_embalagem: string
          estoque_atual: number
          fator_conversao: number
          insumo_id: string
          nome: string
          tipo_codigo: string
          unidade_compra: string
          unidade_uso: string
        }[]
      }
      fn_classificar_cmv_pedido: { Args: { p_id: string }; Returns: string }
      fn_classificar_extrato: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      fn_confirmar_inventario: {
        Args: { p_justificativa: string; p_sessao: string }
        Returns: {
          acuracia: number
          itens_ajustados: number
          valor_divergencia: number
        }[]
      }
      fn_contagem_finalizar: {
        Args: {
          p_observacao?: string
          p_responsavel?: string
          p_sessao: string
        }
        Returns: Json
      }
      fn_contagem_registrar: {
        Args: { p_itens: Json; p_responsavel?: string; p_sessao: string }
        Returns: number
      }
      fn_contar_item: {
        Args: {
          p_insumo: string
          p_obs?: string
          p_qtd: number
          p_sessao: string
        }
        Returns: number
      }
      fn_entrada_rapida: {
        Args: {
          p_fornecedor?: string
          p_fornecedor_id?: string
          p_itens: Json
          p_lote: string
          p_observacao?: string
          p_responsavel?: string
        }
        Returns: Json
      }
      fn_entregadores: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          nome: string
        }[]
      }
      fn_entregas_pedidos_do_dia: {
        Args: { p_data: string }
        Returns: {
          bairro: string
          canal: string
          criado_em: string
          distancia_km: number
          numero_pedido: string
          taxa_entrega: number
        }[]
      }
      fn_estornar_perda: {
        Args: { p_motivo: string; p_perda: string }
        Returns: number
      }
      fn_foody_aplicar: {
        Args: { p_colaborador?: string; p_evento: string }
        Returns: string
      }
      fn_foody_norm: { Args: { p: string }; Returns: string }
      fn_foody_token_hash: { Args: Record<PropertyKey, never>; Returns: string }
      fn_gerar_codigos_barras: {
        Args: Record<PropertyKey, never>
        Returns: {
          codigo: string
          insumo_id: string
          nome: string
        }[]
      }
      fn_gerar_contas_fixas: { Args: { p_mes?: string }; Returns: number }
      fn_historico_usuarios: {
        Args: Record<PropertyKey, never>
        Returns: {
          ator: string
          email: string
          nome: string
        }[]
      }
      fn_importar_evento_anotaai: { Args: { p_evento: string }; Returns: Json }
      fn_limite_consumir: {
        Args: { p_chave: string; p_janela_seg: number; p_max: number }
        Returns: boolean
      }
      fn_limite_livre: {
        Args: { p_chave: string; p_janela_seg: number; p_max: number }
        Returns: boolean
      }
      fn_limite_registrar: { Args: { p_chave: string }; Returns: undefined }
      fn_marcar_atrasadas: { Args: Record<PropertyKey, never>; Returns: number }
      fn_norm_extrato: { Args: { t: string }; Returns: string }
      fn_norm_produto: { Args: { t: string }; Returns: string }
      fn_papel_usuario: { Args: { p_user: string }; Returns: string }
      fn_proximo_codigo_barras: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      fn_publicar_versao_ficha: {
        Args: { p_motivo?: string; p_produto: string }
        Returns: string
      }
      fn_registrar_boleto_dda: {
        Args: {
          p_beneficiario: string
          p_categoria?: string
          p_descricao?: string
          p_ref: string
          p_substitui?: string
          p_valor: number
          p_vencimento: string
        }
        Returns: string
      }
      fn_registrar_perda: {
        Args: {
          p_item: string
          p_motivo: string
          p_observacao?: string
          p_quantidade: number
          p_responsavel?: string
          p_tipo: string
        }
        Returns: Json
      }
      fn_registrar_producao: {
        Args: {
          p_lote: string
          p_obs?: string
          p_qtd_lotes: number
          p_rendimento_real?: number
          p_responsavel?: string
          p_subreceita: string
        }
        Returns: Json
      }
      fn_registrar_recebimento: {
        Args: {
          p_itens: Json
          p_nf: string
          p_observacoes: string
          p_pedido: string
          p_recebido_por: string
          p_status: string
        }
        Returns: string
      }
      fn_simulador_base: { Args: Record<PropertyKey, never>; Returns: Json }
      gos_is_operador: { Args: Record<PropertyKey, never>; Returns: boolean }
      match_depara_nf: {
        Args: { p_desc: string; p_ean: string; p_forn: string }
        Returns: {
          ativo: boolean
          created_at: string
          descricao_norm: string | null
          descricao_xml: string | null
          ean: string | null
          fator_conversao_nf: number
          fornecedor_id: string | null
          id: string
          insumo_id: string
          unidade_xml: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "depara_nf_insumo"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      periodo_atual: { Args: Record<PropertyKey, never>; Returns: string }
      reabrir_mes: {
        Args: { p_comp: string }
        Returns: {
          aberto_em: string | null
          cmv: number | null
          competencia: string
          despesas: number | null
          entradas_caixa: number | null
          faturamento: number | null
          fechado_em: string | null
          observacoes: string | null
          resultado: number | null
          saidas_caixa: number | null
          saldo_caixa: number | null
          status: string
          total_pedidos: number | null
        }
        SetofOptions: {
          from: "*"
          to: "periodos_mensais"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      refresh_bi_vendas_diarias: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      rematch_pendentes: { Args: Record<PropertyKey, never>; Returns: number }
      unaccent: { Args: { "": string }; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
