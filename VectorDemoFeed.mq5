#property strict
#property version "1.00"
#property description "Vector Gold • DEMO feed only • no trading permissions required"
// Attach to a gold chart in a demo terminal. No network or trading functions.
const string DIR="VectorFree\\";
string session;
long lastHistory=0;
int lastOffset=0;

bool Allowed(){
   string symbol=_Symbol;
   StringToUpper(symbol);
   return (StringFind(symbol,"XAUUSD")>=0 || StringFind(symbol,"GOLD")>=0)
      && SymbolInfoString(_Symbol,SYMBOL_CURRENCY_PROFIT)=="USD"
      && AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO
      && TerminalInfoInteger(TERMINAL_CONNECTED)!=0
      && !MQLInfoInteger(MQL_TESTER);
}
bool Publish(const string name, const string content){
   string tmp=DIR+session+"-"+name+".tmp";
   int h=FileOpen(tmp,FILE_WRITE|FILE_TXT|FILE_ANSI|FILE_COMMON,0,CP_UTF8);
   if(h==INVALID_HANDLE)return false;
   uint wrote=FileWriteString(h,content);
   FileClose(h);
   if(wrote==0)return false;
   return FileMove(tmp,FILE_COMMON,DIR+name,FILE_COMMON|FILE_REWRITE);
}
bool Bars(const int offset){
   MqlRates rates[];
   int n=CopyRates(_Symbol,PERIOD_M1,0,7200,rates);
   if(n<100)return false;
   string csv=session+";"+_Symbol+"\n";
   for(int i=0;i<n;i++){
      datetime utc=rates[i].time-offset;
      csv+=StringFormat("%I64d;%.6f;%.6f;%.6f;%.6f\n",(long)utc,rates[i].open,rates[i].high,rates[i].low,rates[i].close);
   }
   return Publish("minute.csv",csv);
}
int OnInit(){
   if(!Allowed()){
      Alert("Vector Feed requires a connected demo account and a USD gold chart (XAUUSD or GOLD).");
      return INIT_FAILED;
   }
   session=IntegerToString(ChartID())+"_"+IntegerToString(GetTickCount64());
   if(!EventSetTimer(1))return INIT_FAILED;
   Print("Vector demo feed: ",_Symbol," • read only");
   return INIT_SUCCEEDED;
}
void OnDeinit(const int reason){
   EventKillTimer();
   Comment("");
}
void OnTimer(){
   if(!Allowed()){
      Comment("Vector | feed paused: demo account and connection required");
      return;
   }
   MqlTick tick;
   if(!SymbolInfoTick(_Symbol,tick)||tick.bid<=0||tick.ask<tick.bid)return;
   datetime utc=TimeGMT();
   int offset=(int)MathRound((double)(TimeTradeServer()-utc)/900.0)*900;
   if(MathAbs(offset)>14*3600)return;
   if((long)utc-lastHistory>=60||lastOffset!=offset){
      if(!Bars(offset)){Comment("Vector | waiting for M1 history");return;}
      lastHistory=(long)utc;
      lastOffset=offset;
   }
   if(!Allowed())return;
   string row=StringFormat("DEMO;%s;%s;%I64d;%I64d;%.6f;%.6f;%.4f;%I64d",session,_Symbol,(long)utc,tick.time_msc-(long)offset*1000,tick.bid,tick.ask,SymbolInfoDouble(_Symbol,SYMBOL_TRADE_CONTRACT_SIZE),AccountInfoInteger(ACCOUNT_LEVERAGE));
   bool ok=Publish("quote.csv",row);
   Comment(ok?"Vector | DEMO DATA ONLY | "+_Symbol:"Vector | cannot update local quote");
}
