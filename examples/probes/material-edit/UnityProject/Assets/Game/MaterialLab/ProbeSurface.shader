Shader "GameHarness/MaterialLab/ProbeSurface"
{
    Properties
    {
        _Color ("Color", Color) = (0.85, 0.33, 0.18, 1)
        _Metallic ("Metallic", Range(0, 1)) = 0.2
        _Glossiness ("Smoothness", Range(0, 1)) = 0.5
        _Mode ("Mode", Float) = 1
        _TintVector ("Tint Vector", Vector) = (0.1, 0.2, 0.3, 0.4)
        _SampleCount ("Sample Count", Integer) = 3
        _MainTex ("Texture", 2D) = "white" {}
        [Toggle(_CUSTOM_EMISSION)] _Emission ("Emission", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" }
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            fixed4 _Color;
            float4 _TintVector;
            sampler2D _MainTex;
            float4 _MainTex_ST;
            float _Metallic;
            float _Glossiness;
            float _Mode;
            int _SampleCount;
            float _Emission;

            struct appdata
            {
                float4 vertex : POSITION;
                float2 uv : TEXCOORD0;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.uv = TRANSFORM_TEX(v.uv, _MainTex);
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                fixed4 c = tex2D(_MainTex, i.uv) * _Color;
                c.rgb += _TintVector.rgb * 0.01 * _Emission;
                c.rgb += 0.001 * _SampleCount + 0.001 * _Mode + 0.001 * _Metallic + 0.001 * _Glossiness;
                return c;
            }
            ENDCG
        }
    }
}